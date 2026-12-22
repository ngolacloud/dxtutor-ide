/* ═══════════ Co-Dev — ui: o painel do diff de um turno (fase 3 do chat) ═══════════
   «Ver diferenças» no cartão abre, à direita do editor (dentro da `.ebody`, como o painel do Code review), a
   lista dos ficheiros que o turno mudou e o patch do escolhido, com o número da linha de cada lado; «Lado a
   lado» abre o diff completo numa tab do editor. Cada ficheiro pede-se ao backend quando é escolhido (um pedido
   novo nunca deixa o anterior pintar). Dono do DOM do painel; texto sempre por `textContent`. */

import { translator } from "../../../app/i18n";
import { CODEV_TURN_DIFF_MESSAGES } from "./turn-diff-messages";
import type { DebugStep } from "../domain/debug-steps";
import { isAcpSession } from "../domain/acp-engine";
import { patchRows, summarizeTurn, type TurnDiffFile, type TurnDiffInfo, type TurnFileDiff } from "../domain/turn-diff";

const t = translator(CODEV_TURN_DIFF_MESSAGES);

export interface TurnDiffPanelDeps {
  file(session: string, checkpoint: number, tree: string, path: string): Promise<TurnFileDiff>;
  /** The whole diff side by side in an editor tab. */
  sideBySide(path: string, before: string, after: string, label: string): void;
}

const MIN_W = 320;
const state = { width: 460 };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const statusWord = (s: string): string => (s === "A" ? t("created") : s === "D" ? t("deleted") : t("changed"));

/** An agent of the person's account has no checkpoints to go back to (ADR-0010 A2e): its diff names the turn. */
const since = (session: string, id: number): string => t(isAcpSession(session) ? "sinceTurn" : "since", { id });
const sideLabel = (session: string, id: number): string => t(isAcpSession(session) ? "sideTurn" : "sideLabel", { id });

export function makeTurnDiffPanel(deps: TurnDiffPanelDeps) {
  let seq = 0;

  const host = (): HTMLElement | null => document.getElementById("ebody")?.parentElement ?? null;

  function close(): void {
    seq++;
    document.getElementById("td-side")?.remove();
    const h = host();
    if (h) {
      h.classList.remove("td-split");
      h.style.removeProperty("--td-w");
    }
  }

  function bindResize(grip: HTMLElement, h: HTMLElement): void {
    grip.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      const x0 = ev.clientX;
      const w0 = state.width;
      const move = (e: MouseEvent) => {
        const max = Math.max(MIN_W, h.clientWidth - 260);
        state.width = Math.round(Math.min(max, Math.max(MIN_W, w0 + (x0 - e.clientX))));
        h.style.setProperty("--td-w", state.width + "px");
      };
      const up = () => {
        document.removeEventListener("mousemove", move);
        document.removeEventListener("mouseup", up);
      };
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    });
  }

  function counts(f: { added: number | null; removed: number | null }): HTMLElement[] {
    if (f.added === null || f.removed === null) return [node("span", "td-bin", t("binary"))];
    return [node("span", "td-add", `+${f.added}`), node("span", "td-del", `−${f.removed}`)];
  }

  function renderFile(session: string, body: HTMLElement, f: TurnDiffFile, d: TurnFileDiff, info: TurnDiffInfo): void {
    body.replaceChildren();
    const hd = node("div", "td-fhd");
    hd.append(node("span", "td-fpath", f.path), node("span", "td-fst", statusWord(f.status)));
    if (!d.binary && (d.before !== null || d.after !== null)) {
      const b = node("button", "lnk td-side-by-side", t("sideBySide"));
      b.onclick = () => deps.sideBySide(f.path, d.before ?? "", d.after ?? "", sideLabel(session, info.checkpoint));
      hd.append(b);
    }
    body.append(hd);
    if (d.binary) {
      body.append(node("div", "td-note", t("binaryFile")));
      return;
    }
    const table = node("table", "td-patch");
    // the diff comments (feature `comments`) read these: the file, the diff it is, and each code row's kind and numbers
    table.dataset.dcPath = f.path;
    table.dataset.dcSrc = since(session, info.checkpoint);
    for (const r of patchRows(d.patch)) {
      const tr = node("tr", `td-r td-r-${r.kind}`);
      const oldN = r.kind === "del" ? String(r.line) : r.kind === "ctx" ? String(r.old) : "";
      const newN = r.kind === "add" || r.kind === "ctx" ? String(r.line) : "";
      const mark = r.kind === "add" ? "+" : r.kind === "del" ? "−" : "";
      if (r.kind === "hunk" || r.kind === "note") {
        const td = node("td", "td-h", r.text);
        td.colSpan = 4;
        tr.append(td);
      } else {
        tr.dataset.dc = `${r.kind}|${oldN}|${newN}`;
        tr.append(node("td", "td-ln", oldN), node("td", "td-ln", newN), node("td", "td-mk", mark), node("td", "td-code", r.text));
      }
      table.append(tr);
    }
    body.append(table);
    if (d.truncated) body.append(node("div", "td-note", t("truncated")));
  }

  function select(session: string, info: TurnDiffInfo, f: TurnDiffFile, list: HTMLElement, body: HTMLElement): void {
    for (const b of Array.from(list.children)) b.classList.toggle("on", (b as HTMLElement).dataset.path === f.path);
    body.replaceChildren(node("div", "td-note", t("loading")));
    const mine = ++seq;
    deps
      .file(session, info.checkpoint, info.tree, f.path)
      .then((d) => {
        if (mine === seq) renderFile(session, body, f, d, info);
      })
      .catch((e: unknown) => {
        if (mine === seq) body.replaceChildren(node("div", "td-note td-err", e instanceof Error ? e.message : String(e)));
      });
  }

  /** ADR-0020 L2: what the Co-Dev did in the debugger in this turn — folded, above the files; text, never HTML. */
  function debugSteps(steps: DebugStep[]): HTMLElement {
    const box = node("details", "td-dbg");
    box.append(node("summary", "td-dbg-t", steps.length === 1 ? t("debugStep") : t("debugSteps", { n: steps.length })));
    const ol = node("ol", "td-dbg-l");
    for (const s of steps) {
      const li = node("li", s.error ? "td-dbg-s td-err" : "td-dbg-s");
      li.append(node("code", "td-dbg-a", s.action));
      if (s.outcome) li.append(node("span", "td-dbg-o", s.outcome));
      if (s.before) li.append(node("span", "td-dbg-b", t("debugBefore", { value: s.before })));
      ol.append(li);
    }
    box.append(ol);
    return box;
  }

  function open(session: string, info: TurnDiffInfo, steps: DebugStep[] = []): void {
    const h = host();
    if (!h) return;
    document.getElementById("td-side")?.remove();
    const side = node("aside", "td-side");
    side.id = "td-side";
    const grip = node("div", "td-resize");
    grip.title = t("resize");
    const sum = summarizeTurn(info);
    const hd = node("div", "td-hd");
    const x = node("button", "td-x", "×");
    x.title = t("close");
    x.onclick = close;
    hd.append(
      node("b", "td-title", t("title")),
      node("span", "td-n", sum.files === 1 ? t("fileChanged") : t("filesChanged", { n: sum.files })),
      node("span", "td-add", `+${sum.added}`),
      node("span", "td-del", `−${sum.removed}`),
      x,
    );
    const sub = node("div", "td-sub", since(session, info.checkpoint));
    const list = node("div", "td-files");
    const body = node("div", "td-body");
    for (const f of info.files) {
      const b = node("button", "td-file");
      b.dataset.path = f.path;
      b.title = `${f.path} — ${statusWord(f.status)}`;
      b.append(node("span", `td-st td-st-${f.status}`, f.status), node("span", "td-path", f.path), ...counts(f));
      b.onclick = () => select(session, info, f, list, body);
      list.append(b);
    }
    if (info.more > 0) list.append(node("div", "td-note", t("more", { n: info.more })));
    side.append(grip, hd, sub, ...(steps.length ? [debugSteps(steps)] : []), list, body);
    h.append(side);
    h.classList.add("td-split");
    h.style.setProperty("--td-w", state.width + "px");
    bindResize(grip, h);
    if (info.files[0]) select(session, info, info.files[0], list, body);
  }

  return { open, close };
}
