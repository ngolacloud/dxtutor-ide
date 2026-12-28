/* ═════════ feature `testing` — domínio: o Python de um projecto ═════════
   O comando de testes detectado diz `python3` (vale em qualquer sítio: a integração corre-o noutra worktree, onde o
   ambiente virtual não existe). Na pasta aberta, usa-se o interpretador do ambiente virtual dela. PURO. */

/** Onde pode estar o interpretador do ambiente virtual, relativo à pasta (a mesma ordem do `python_for` do backend). */
export const venvPrograms = (os: string): { dir: string; program: string }[] =>
  [".venv", "venv"].map((v) => (os === "windows" ? { dir: `${v}\\Scripts`, program: "python.exe" } : { dir: `${v}/bin`, program: "python" }));

/** `python3 -m pytest -q` → `.venv/bin/python -m pytest -q`; sem ambiente virtual, o `python` do Windows ou o `python3`. */
export function withPython(cmd: string, venv: string | null, os: string): string {
  const python = venv ?? (os === "windows" ? "python" : "python3");
  return cmd.replace(/^python3?(?=\s)/, () => python);
}
