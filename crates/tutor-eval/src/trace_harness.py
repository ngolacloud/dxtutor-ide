#!/usr/bin/env python3
"""Harness honesto de traçado passo-a-passo (estilo "Python Tutor").

Corre o programa do aluno sob ``sys.settrace`` e produz um TRAÇO REAL da
execução: cada passo é uma linha/call/return efectivamente executada, com as
variáveis locais do frame do aluno (nome, repr truncado, type().__name__), a
profundidade da pilha e o comprimento do stdout acumulado até ali. Nada é
inventado — se o programa falhar, a mensagem vai no JSON; se exceder o tecto de
passos, pára e assinala a truncagem.

Uso: ``python3 trace_harness.py <ficheiro-do-aluno>``

As outras threads do programa também são seguidas (``threading.settrace``): cada
passo diz a thread, o relógio e o tempo de CPU dela. Um programa que não acaba (duas threads à espera uma da outra) pára ao
fim de ``STOP_S`` com o que já se viu.

Emite para o **stdout real** (guardado antes de redireccionar) um único objecto
JSON:  ``{"steps": [...], "threads": [...], "stdout": "...", "error"?: "...",
"truncated"?: N, "stopped_us"?: N}``.
O stdout do programa do aluno é capturado à parte (redirecção de ``sys.stdout``),
nunca contaminando o JSON.
"""

import collections
import io
import itertools
import json
import os
import sys
import threading
import time
import traceback
import types

# Tecto de passos: ao exceder, abortamos a execução (excepção interna) e
# assinalamos a truncagem, em vez de deixar um ciclo correr até ao timeout.
MAX_STEPS = 2000

# Quando se pára um programa que não acaba: antes do tempo limite de quem nos corre
# (15 s, com o arranque do contentor), para o traço não se perder.
STOP_S = 10

# Comprimento máximo do repr de cada variável local.
REPR_TRUNC = 80


# O grafo do heap de um passo: até quantos objectos e quantos elementos de cada um.
HEAP_OBJECTS = 30
HEAP_ITEMS = 8
# E quantos elementos no traço inteiro: um ciclo que mexe em muitos objectos repetia-os em cada passo.
HEAP_TOTAL = 40000

# O que se mostra como valor, sem caixa própria; e o que nunca se segue (é código, não dados).
_PLAIN = (int, float, complex, str, bytes, bool, type(None), type(Ellipsis), range)
_CODE = (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, types.MethodType, type)


def _parts(value):
    """Os primeiros elementos de um objecto e quantos são, sem correr o ``__iter__`` nem as propriedades dele."""
    if isinstance(value, dict):
        first = list(itertools.islice(dict.items(value), HEAP_ITEMS))
        return [(_safe_repr(k), v) for k, v in first], dict.__len__(value), True
    for kind in (list, tuple, set, frozenset, collections.deque):
        if isinstance(value, kind):
            first = list(itertools.islice(kind.__iter__(value), HEAP_ITEMS))
            keyed = kind in (list, tuple, collections.deque)
            return [(str(i) if keyed else "", v) for i, v in enumerate(first)], kind.__len__(value), True
    parts = []
    for cls in type(value).__mro__:
        slots = cls.__dict__.get("__slots__", ())
        for slot in (slots,) if isinstance(slots, str) else tuple(slots):
            member = cls.__dict__.get(slot)
            if isinstance(member, types.MemberDescriptorType):
                try:
                    parts.append((slot, member.__get__(value)))
                except AttributeError:
                    pass
    try:
        fields = object.__getattribute__(value, "__dict__")
    except AttributeError:
        fields = {}
    if isinstance(fields, dict):
        parts.extend((str(k), v) for k, v in list(fields.items()))
    return parts[:HEAP_ITEMS], len(parts), False


def _boxed(value):
    return not isinstance(value, _PLAIN) and not isinstance(value, _CODE)


def _heap(values):
    """Os objectos a que se chega por ``values``, por largura, com quem aponta para quem."""
    seen, queue, out = {}, collections.deque(), []

    def ref(value):
        if not _boxed(value):
            return None
        key = hex(id(value))
        if key not in seen:
            if len(seen) >= HEAP_OBJECTS:
                return None
            seen[key] = value  # segura-o: o endereço não muda de dono a meio
            queue.append(key)
        return key

    at = [ref(v) for v in values]
    while queue:
        key = queue.popleft()
        value = seen[key]
        try:
            parts, size, sized = _parts(value)
        except Exception:  # noqa: BLE001 - um objecto estranho mostra-se só pelo repr
            parts, size, sized = [], 0, False
        items = []
        for name, part in parts:
            to = ref(part)
            items.append({"key": name, "value": _type_name(part) if to else _safe_repr(part), "to": to})
        if not parts and not sized:
            items.append({"key": "", "value": _safe_repr(value)})
        out.append({
            "id": key,
            "ty": _type_name(value),
            "note": "len " + str(size) if sized else "",
            "items": items,
            "more": size - len(parts),
        })
    return at, out


class _StepLimit(Exception):
    """Sinal interno: atingiu-se MAX_STEPS; aborta a execução ordenadamente."""


def _safe_repr(value):
    """repr() defensivo e truncado — nunca rebenta, nunca devolve algo enorme."""
    try:
        text = repr(value)
    except Exception:  # noqa: BLE001 - repr do aluno pode levantar qualquer coisa
        text = "<unrepresentable>"
    if len(text) > REPR_TRUNC:
        text = text[:REPR_TRUNC] + "..."
    return text


def _type_name(value):
    try:
        return type(value).__name__
    except Exception:  # noqa: BLE001
        return "?"


def main():
    if len(sys.argv) < 2:
        json.dump({"steps": [], "stdout": "", "error": "no student file given"},
                  sys.stdout)
        return

    student_file = sys.argv[1]
    with open(student_file, "r", encoding="utf-8") as handle:
        source = handle.read()

    steps = []
    state = {"count": 0, "truncated": False, "error": None}

    # Guardamos o stdout REAL antes de redireccionar: é por aqui que sai o JSON.
    real_stdout = sys.stdout
    captured = io.StringIO()

    # Um número por thread: o ``get_ident`` repete-se depois de uma acabar.
    here = threading.local()
    threads = []
    began = time.perf_counter_ns()

    def mark():
        """Agora, na thread que chama: o número dela, o relógio e o CPU que gastou."""
        info = getattr(here, "info", None)
        if info is None:
            info = here.info = {
                "id": len(threads),
                "name": threading.current_thread().name,
            }
            threads.append(info)
        return {
            "thread": info["id"],
            "t_us": (time.perf_counter_ns() - began) // 1000,
            "cpu_us": time.thread_time_ns() // 1000,
        }

    out_lock = threading.Lock()

    def emit(error=None, stopped_us=None):
        """Escreve o JSON uma só vez: ou no fim do programa ou ao pará-lo."""
        if not out_lock.acquire(blocking=False):
            return
        # as outras threads podem ainda estar a acrescentar passos
        result = {
            "steps": list(steps),
            "threads": [dict(t) for t in list(threads)],
            "stdout": captured.getvalue(),
        }
        if error is not None:
            result["error"] = error
        if state["truncated"]:
            result["truncated"] = MAX_STEPS
        if state.get("heap_until") is not None:
            result["heap_until"] = state["heap_until"]
        if stopped_us is not None:
            result["stopped_us"] = stopped_us
        json.dump(result, real_stdout)
        real_stdout.flush()

    def stop():
        emit(error=state["error"], stopped_us=(time.perf_counter_ns() - began) // 1000)
        os._exit(0)

    def frame_depth(frame):
        """Profundidade = nº de frames-do-aluno acima deste (módulo = 0)."""
        depth = 0
        parent = frame.f_back
        while parent is not None:
            if parent.f_code.co_filename == student_file:
                depth += 1
            parent = parent.f_back
        return depth

    def collect_locals(frame):
        """As variáveis do frame e o heap a que chegam (None: igual ao do passo anterior desta thread)."""
        out = []
        # list(...) congela a vista: o dicionário pode mudar durante a iteração.
        found = [(n, v) for n, v in list(frame.f_locals.items()) if n != "__builtins__"]
        if state.get("heap_until") is None:
            ats, heap = _heap([v for _, v in found])
        else:
            ats, heap = [None] * len(found), []
        if getattr(here, "heap", None) == heap:
            heap = None
        else:
            here.heap = heap
            state["heap_items"] = state.get("heap_items", 0) + sum(1 + len(o["items"]) for o in heap)
            if state["heap_items"] > HEAP_TOTAL and state.get("heap_until") is None:
                state["heap_until"] = state["count"] + 1
        for (name, value), at in zip(found, ats):
            out.append({
                "name": name,
                "value": _safe_repr(value),
                "ty": _type_name(value),
                "at": at,
            })
        return out, heap

    def tracer(frame, event, arg):
        # Só rastreamos o ficheiro do aluno — ignoramos frames internos/harness.
        if frame.f_code.co_filename != student_file:
            return tracer
        if event in ("line", "call", "return"):
            if state["count"] >= MAX_STEPS:
                state["truncated"] = True
                # Abortar a execução de forma ordenada (desliga o trace e
                # propaga até ao exec); evita deixar um ciclo correr até ao
                # timeout de parede.
                raise _StepLimit()
            now = mark()
            seen_locals, heap = collect_locals(frame)
            steps.append({
                "mark": dict(now, before=event != "return"),
                "line": frame.f_lineno,
                "event": event,
                "func": frame.f_code.co_name,
                "depth": frame_depth(frame),
                "locals": seen_locals,
                "heap": heap,
                "stdout_len": len(captured.getvalue()),
            })
            state["count"] += 1
        return tracer

    def thread_failed(args):
        if not issubclass(args.exc_type, (_StepLimit, SystemExit)) and state["error"] is None:
            name = args.thread.name if args.thread else "?"
            text = traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback, limit=8)
            state["error"] = "in thread " + name + ":\n" + "".join(text)

    namespace = {"__name__": "__main__", "__file__": student_file}

    old_stdout = sys.stdout
    sys.stdout = captured
    mark()  # a thread principal é a número 0
    watch = threading.Timer(STOP_S, stop)
    watch.daemon = True
    watch.start()
    threading.excepthook = thread_failed
    threading.settrace(tracer)
    sys.settrace(tracer)
    try:
        code_obj = compile(source, student_file, "exec")
        exec(code_obj, namespace)  # noqa: S102 - sandboxed no runner Rust
        # o Python espera pelas threads que não são daemon antes de sair
        for other in threading.enumerate():
            if other is not threading.current_thread() and not other.daemon:
                other.join()
    except _StepLimit:
        pass  # truncagem já assinalada em state
    except SystemExit:
        pass  # sys.exit() do aluno é um fim normal
    except BaseException:  # noqa: BLE001 - queremos a mensagem, não rebentar
        state["error"] = traceback.format_exc(limit=8)
    finally:
        sys.settrace(None)
        threading.settrace(None)
        sys.stdout = old_stdout

    watch.cancel()
    emit(error=state["error"])


if __name__ == "__main__":
    main()
