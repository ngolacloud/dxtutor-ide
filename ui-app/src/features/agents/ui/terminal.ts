/* ═════════ feature `agents` — o terminal de um agente (xterm.js) ═════════
   Um nó por corrida, que sobrevive à troca de separadores: o `show` do editor esvazia o `#ebody` e o separador do
   agente volta a pôr lá o MESMO nó (o xterm continua vivo, com o que já escreveu). As cores e as teclas que ficam
   para a IDE são as do terminal do painel.
   Um terminal escondido (o nó fora do documento) não escreve nada: com vários agentes, o xterm de cada um
   processava a saída mesmo sem ninguém a ver. Ao voltar, escreve de uma vez o que chegou entretanto (do registo do
   caso de uso), ou, se parte disso já saiu do registo, recomeça a partir dele. */

import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { openTerminal } from "../../../app/adopted-styles";
import "@xterm/xterm/css/xterm.css";
import { isAppKey, sendAltArrow, themeFromTokens } from "../../panel/ui/terminal-view";
import type { Agents } from "../application/agents-service";
import type { AgentRun } from "../domain/agents";

interface View {
  el: HTMLElement;
  term: Terminal;
  fit: FitAddon;
  host: HTMLElement;
  opened: boolean;
  /** até onde a saída do agente já foi escrita neste xterm (a marca do `agents.received`) */
  seen: number;
  observer: ResizeObserver | null;
}

export function makeAgentTerminals(agents: Agents, text: { warn: (r: AgentRun) => string; exited: (r: AgentRun) => string }) {
  const views = new Map<string, View>();

  const visible = (v: View): boolean => v.opened && v.el.isConnected;

  /** Escreve o que o agente mandou desde a última vez; e, se acabou, a linha do fim (depois da saída, nunca antes). */
  function catchUp(id: string, v: View): void {
    const missing = agents.since(id, v.seen);
    if (missing === null) {
      v.term.reset();
      delete v.el.dataset.exited;
      const all = agents.backlog(id);
      if (all) v.term.write(all);
    } else if (missing) v.term.write(missing);
    v.seen = agents.received(id);
    const r = agents.get(id);
    if (r && r.exitedAt !== null && !v.el.dataset.exited) {
      v.el.dataset.exited = "1";
      v.term.write(`\r\n\x1b[2m${text.exited(r)}\x1b[0m\r\n`);
    }
  }

  agents.onData((id) => { const v = views.get(id); if (v && visible(v)) catchUp(id, v); });
  agents.onChange(() => {
    for (const [id, v] of views) {
      if (!agents.get(id)) { dispose(id); continue; }
      if (visible(v)) catchUp(id, v);
    }
  });

  function fitNow(id: string): void {
    const v = views.get(id);
    if (!v || !v.el.isConnected || v.el.clientWidth < 20 || v.el.clientHeight < 10) return;
    try { v.fit.fit(); } catch { /* sem medidas ainda */ }
    if (agents.get(id)?.exitedAt === null) void agents.resize(id, v.term.rows, v.term.cols).catch(() => {});
  }

  function create(r: AgentRun): View {
    const el = document.createElement("div");
    el.className = "agx-view";
    el.dataset.id = r.id;
    const warn = document.createElement("div");
    warn.className = "agx-warn";
    warn.textContent = text.warn(r);
    const host = document.createElement("div");
    host.className = "agx-term";
    el.append(warn, host);
    const css = getComputedStyle(document.documentElement);
    const term = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      fontFamily: css.getPropertyValue("--font-mono").trim() || "monospace",
      fontSize: 13,
      lineHeight: 1.15,
      scrollback: 10000,
      theme: themeFromTokens(),
      macOptionIsMeta: true,
      drawBoldTextInBrightColors: false,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.onData((s) => { if (agents.get(r.id)?.exitedAt === null) void agents.write(r.id, s).catch(() => {}); });
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const c = e.ctrlKey || e.metaKey;
      if (c && e.shiftKey && e.code === "KeyC") { if (term.hasSelection()) document.execCommand("copy"); e.preventDefault(); return false; }
      if (c && e.shiftKey && e.code === "KeyV") { e.preventDefault(); void navigator.clipboard?.readText().then((t) => t && term.paste(t)).catch(() => {}); return false; }
      if (isAppKey(e)) return false;
      return !sendAltArrow(term, e);
    });
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => fitNow(r.id)) : null;
    observer?.observe(host);
    const v: View = { el, term, fit, host, opened: false, seen: 0, observer };
    views.set(r.id, v);
    return v;
  }

  function dispose(id: string): void {
    const v = views.get(id);
    if (!v) return;
    v.observer?.disconnect();
    v.term.dispose();
    v.el.remove();
    views.delete(id);
  }

  return {
    /** Põe o terminal da corrida `id` em `host` (o `#ebody` do separador). */
    mount(id: string, host: HTMLElement): void {
      const r = agents.get(id);
      if (!r) return;
      const v = views.get(id) ?? create(r);
      host.appendChild(v.el);
      /* o xterm abre-se já no documento (precisa das medidas); o que o agente escreveu antes (ou enquanto o
         separador estava escondido) vem do registo */
      if (!v.opened) {
        v.opened = true;
        openTerminal(v.term, v.host);
      }
      catchUp(id, v);
      requestAnimationFrame(() => { fitNow(id); v.term.focus(); });
    },
    dispose,
  };
}
