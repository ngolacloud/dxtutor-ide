/* ═════════ feature `panel` — o que a pessoa escolheu para os terminais ═════════
   Guardado nesta máquina; vale para os do painel e para os dos agentes. */

import { LS } from "../../../app/store/storage";

const META = "termOptionMeta";

/** macOS: a tecla Option é o Meta da shell (Option+B anda uma palavra). Por omissão escreve os caracteres do teclado — em
 *  muitos o @, o # e as chavetas só se escrevem com ela. */
export const optionIsMeta = (): boolean => LS.get<unknown>(META, false) === true;
export const setOptionIsMeta = (on: boolean): void => LS.set(META, on);
