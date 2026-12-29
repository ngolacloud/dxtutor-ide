/* O contador de problemas da barra de estado (`#st-prob`), com os ícones da casa e na cor da barra, como no VS Code. Tem
   dois donos — os diagnósticos da página e o painel real do desktop —, por isso o desenho vive aqui. */
import { svg } from "./icons";

/** `null`: a análise ainda corre. */
export function drawProblemCount(errors: number | null, warnings: number | null): void {
  const el = document.getElementById("st-prob");
  if (el) el.innerHTML = `${svg("error")}<span>${errors ?? "…"}</span>${svg("warning")}<span>${warnings ?? "…"}</span>`;
}
