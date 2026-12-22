/* ═══════════ feature `scm` — delegated event dispatch (ADR-0002, Fase 4) ═══════════
   O ÚNICO listener delegado da feature Source Control. Os componentes (`renderScmPane`,
   `gfGuide`, `drawTimeline`) emitem markup com `data-action` (o nome da acção) e um
   `data-on` opcional (o seu único payload em string); este módulo liga um só handler
   ao `document` para `click`/`change`/`input`, sobe do alvo do evento até ao
   `[data-action]` mais próximo, e corre a entrada correspondente da tabela. Fim dos
   `onclick` inline a resolver nomes livres no `window`.

   Porquê `data-on` para o payload (e não um `data-*` à medida): o harness golden
   (`tests/harness.ts`, `STRIPPED_ATTRS`) remove EXACTAMENTE `data-action` e `data-on`
   antes de comparar os snapshots — logo a migração para fora dos handlers inline só é
   invisível aos goldens enquanto todo o payload viajar em `data-on`. Um `data-*`
   próprio vazaria para o snapshot.

   O `closest('[data-action]')` substitui o antigo `event.stopPropagation()`: num clique
   num botão-de-acção dentro de uma `.scm-row` (que também tem acção), o ancestral mais
   próximo é o botão — só a acção dele corre; a da linha não dispara.

   Este ficheiro é cablagem pura: nunca toca em `window`, no bridge nem no domínio. A
   tabela de acções (os efeitos) é construída por `features/scm.ts`, o único sítio que
   tem à mão tanto as funções locais como o legacy bridge. Cópia fiel do mecanismo de
   `features/codev/ui/actions.ts`, com uma chave de handler própria para as features
   coexistirem no mesmo `document` sem se sobreporem. */

/** Uma acção disparada: o payload `data-on` descodificado, o próprio elemento
 *  `[data-action]` e o `value` do elemento quando é input/select. O browser já
 *  descodificou as entidades HTML em `data-on`, por isso `on` é a string simples que
 *  o componente escapou à saída. */
export interface ActionEvent {
  on: string;
  el: HTMLElement;
  value: string;
}

/** Uma entrada da tabela: a que evento DOM responde e o que faz. Manter o tipo de
 *  evento na entrada é o que permite a um só listener físico servir botões `click`,
 *  `change` e `input` sem um disparar o handler do outro. */
export interface ActionSpec {
  on: "click" | "change" | "input";
  run: (e: ActionEvent) => void;
}

export type ActionTable = Record<string, ActionSpec>;

/* O handler guarda-se no `document` para que uma reavaliação da feature (o harness
   reimporta toda a cadeia de módulos por teste) substitua a ligação anterior em vez
   de empilhar uma segunda. A chave é própria da feature `scm` — distinta das do
   Co-Dev/codereview — por isso os listeners coexistem e cada um ignora as acções do
   outro (a procura na tabela devolve `undefined`). */
const HANDLER_KEY = "__scmActionHandler__";
const EVENTS = ["click", "change", "input"] as const;
const KEY_HANDLER = "__scmKeyHandler__";

/** Instala o único listener delegado. Idempotente: uma segunda chamada troca a tabela
 *  e larga o handler anterior, para que re-arranques nunca dupliquem disparos. */
export function bindActions(table: ActionTable): void {
  const doc = document as Document & { [HANDLER_KEY]?: EventListener };
  const prev = doc[HANDLER_KEY];
  if (prev) for (const type of EVENTS) document.removeEventListener(type, prev);

  const handle: EventListener = (ev) => {
    const target = ev.target as HTMLElement | null;
    const el = target?.closest<HTMLElement>("[data-action]");
    if (!el) return;
    const spec = table[el.dataset.action ?? ""];
    if (!spec || spec.on !== ev.type) return;
    spec.run({
      on: el.dataset.on ?? "",
      el,
      value: (el as HTMLInputElement).value ?? "",
    });
  };

  /* teclado (o pane à GitLens, 2026-12-22): uma linha com `role="button"` e foco (ficheiro, ramo, commit) corre a sua
     acção de clique com Enter ou Espaço — só quando o foco está NA linha, nunca num botão ou campo dentro dela */
  const key: EventListener = (ev) => {
    const k = ev as KeyboardEvent, el = k.target as HTMLElement | null;
    if ((k.key !== "Enter" && k.key !== " ") || !el || el.getAttribute?.("role") !== "button" || !el.dataset?.action) return;
    const spec = table[el.dataset.action];
    if (!spec || spec.on !== "click") return;
    k.preventDefault();
    spec.run({ on: el.dataset.on ?? "", el, value: "" });
  };
  doc[HANDLER_KEY] = handle;
  for (const type of EVENTS) document.addEventListener(type, handle);
  const kdoc = document as Document & { [KEY_HANDLER]?: EventListener };
  if (kdoc[KEY_HANDLER]) document.removeEventListener("keydown", kdoc[KEY_HANDLER]);
  kdoc[KEY_HANDLER] = key;
  document.addEventListener("keydown", key);
}
