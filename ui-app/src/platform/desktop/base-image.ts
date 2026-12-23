/* ═════════ a imagem dos passos de contentores do auto-teste ═════════
   Era a primeira de `docker images`, a mais recente: numa máquina com projectos, a de um projecto da pessoa — que pode
   nem ter shell, e que o auto-teste não tem de correr. Só serve uma imagem de base conhecida, com shell. */

const BASES = ["alpine", "busybox", "debian", "ubuntu", "python", "node", "rust"];

/** A primeira imagem de base com shell na saída de `docker images --format {{.Repository}}:{{.Tag}}`, ou "". */
export function baseImage(list: string): string {
  const all = list.split("\n").map((x) => x.trim()).filter((x) => x && !x.includes("<none>"));
  for (const b of BASES) {
    const hit = all.find((x) => x.startsWith(b + ":"));
    if (hit) return hit;
  }
  return "";
}
