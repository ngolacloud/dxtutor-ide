#!/usr/bin/env python3
"""O veredicto do auto-teste (ADR-0009 H9.4): lê o relatório JSON que a app escreveu e diz se passou.

    python3 scripts/selftest-verdict.py <report.json> [passo,passo…]

Passou = o relatório existe e lê-se, `errors` está vazio, `stepErrors` está vazio e nenhum passo começa por «FAIL»,
nem tem um «FAIL:» num valor lá dentro (L35).
Com passos pedidos (o --only do selftest.sh), cada um tem de ter CORRIDO: um passo pedido que ficou `skipped`, ou que
se saltou a si próprio (não havia Vault, Loki, servidor de linguagem…), não prova nada e o veredicto di-lo.

Saída: 0 passou; 1 falhou (ou não há relatório); 3 tudo o que correu passou, mas um passo pedido não correu.
"""
import json
import sys


def skipped_reason(value):
    """O motivo, quando o passo não correu (o runner pô-lo `skipped` ou ele saltou-se); None quando correu."""
    if isinstance(value, str) and value.lower().startswith("skipped"):
        return value
    if isinstance(value, dict) and "skipped" in value and len(value) <= 2:
        return "skipped: " + str(value["skipped"])
    return None


def nested_fails(value, path=""):
    """Os «FAIL: …» dentro do valor de um passo que chegou ao fim: [(caminho, texto)]."""
    if isinstance(value, str):
        return [(path, value)] if path and value.startswith("FAIL:") else []
    if isinstance(value, dict):
        pairs = [(f"{path}.{k}" if path else str(k), v) for k, v in value.items()]
    elif isinstance(value, list):
        pairs = [(f"{path}[{i}]", v) for i, v in enumerate(value)]
    else:
        return []
    return [f for p, v in pairs for f in nested_fails(v, p)]


def verdict(report, wanted):
    """(código, linhas) de um relatório já lido."""
    lines, failed = [], False
    if not isinstance(report, dict) or not isinstance(report.get("steps"), dict):
        return 1, ["FALHOU: o relatório não tem «steps» (a app não chegou ao fim?)"]
    steps = report["steps"]
    errors = report.get("errors") or []
    step_errors = report.get("stepErrors") or {}
    for name, value in steps.items():
        if isinstance(value, str) and value.startswith("FAIL"):
            lines.append(f"FAIL     {name}: {value[:300]}")
            failed = True
        for where, text in nested_fails(value):
            lines.append(f"FAIL     {name} ({where}): {text[:300]}")
            failed = True
    for name, errs in step_errors.items():
        lines.append(f"ERROS    {name}: {len(errs)} — {str(errs[0])[:200] if errs else ''}")
        failed = True
    if errors and not step_errors:
        lines.append(f"ERROS    (fora dos passos) {len(errors)} — {str(errors[0])[:200]}")
        failed = True
    not_run = []
    for name in wanted:
        if name not in steps:
            not_run.append(f"NÃO CORREU {name}: não está no relatório (a app não chegou lá, ou o passo só corre com outra condição)")
        else:
            why = skipped_reason(steps[name])
            if why:
                not_run.append(f"NÃO CORREU {name}: {why[:200]}")
    lines.extend(not_run)
    ran = [n for n, v in steps.items() if skipped_reason(v) is None]
    own_skips = [n for n, v in steps.items() if skipped_reason(v) and skipped_reason(v) != "skipped" and n not in wanted]
    lines.append(f"passos que correram: {len(ran)} de {len(steps)}" + (f"; saltaram-se sozinhos: {', '.join(own_skips)}" if own_skips else ""))
    if failed:
        lines.append("VEREDICTO: FALHOU")
        return 1, lines
    if not_run:
        lines.append("VEREDICTO: INCOMPLETO (um passo pedido não correu)")
        return 3, lines
    lines.append("VEREDICTO: PASSOU")
    return 0, lines


def main(argv):
    if len(argv) < 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    wanted = [s.strip() for s in (argv[2] if len(argv) > 2 else "").split(",") if s.strip()]
    try:
        with open(argv[1], encoding="utf-8") as fh:
            report = json.load(fh)
    except FileNotFoundError:
        print(f"FALHOU: não há relatório em {argv[1]} (a app saiu antes de o escrever?)")
        return 1
    except (OSError, ValueError) as e:
        print(f"FALHOU: o relatório {argv[1]} não se lê: {e}")
        return 1
    code, lines = verdict(report, wanted)
    print("\n".join(lines))
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv))
