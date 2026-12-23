/* ADR-0020 L4 — mudar o valor de uma variável na própria linha do pane: o valor passa a um campo; Enter grava, Escape
   ou sair do campo deixa como estava. */

export function editValue(row: HTMLElement, label: string, commit: (value: string) => void, cancel: () => void): void {
  const cell = row.querySelector<HTMLElement>(".v");
  if (!cell || row.querySelector(".dbg-var-in")) return;
  const was = cell.textContent ?? "";
  const input = document.createElement("input");
  input.className = "inp dbg-var-in notr";
  input.value = was;
  input.setAttribute("aria-label", label);
  let over = false;
  const end = (f: () => void): void => { if (!over) { over = true; f(); } };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); const v = input.value.trim(); end(() => (v && v !== was ? commit(v) : cancel())); }
    else if (e.key === "Escape") { e.preventDefault(); end(cancel); }
  });
  input.addEventListener("blur", () => end(cancel));
  cell.replaceChildren(input);
  input.focus();
  input.select();
}
