/* ═════════ dxtutor IDE — estado com dono (ADR-0004, U3) ═════════
   Cada estado partilhado tem um DONO, um módulo de `app/store/` que guarda o valor: quem lê ou escreve passa por ele, e
   cada mudança emite o seu evento no bus. Durante a migração o dono também publicava o valor no `window` por um acessor
   (`ownedGlobal`); os últimos seis (`cur`, `FS`, `ROOT`, `ACTIVE`, `PANE`, `LOCALE`) saíram na U7p26b do ADR-0011. */

export interface Owned<T> {
  get(): T;
  set(v: T): void;
}

/** Um valor com dono; `changed(next, prev)` corre a cada mudança real. Cada avaliação começa em `initial` (nos testes,
 *  cada `bootApp` reavalia o store: é o reset por teste). */
export function ownedValue<T>(initial: T, changed?: (next: T, prev: T) => void): Owned<T> {
  let value = initial;
  const set = (v: T): void => {
    const prev = value;
    value = v;
    if (!Object.is(prev, v)) changed?.(v, prev);
  };
  return { get: () => value, set };
}
