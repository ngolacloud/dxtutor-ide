/* ═════════ dxtutor IDE — startup (arranque da cadeia de módulos) ═════════
   A sequência de arranque `boot → boot3 → … → boot7 → i18nBoot` corre aqui, no módulo que o main.ts importa DEPOIS do
   app/boot-steps.ts e ANTES do bridge.ts, do pair.ts e do painel: só pode correr quando todos os donos já avaliaram, e o
   bridge, o PairCode e o painel contam com a app já arrancada quando avaliam. Com imports estáticos não dá para
   intercalar chamadas no main.ts — por isso o arranque continua a ser um módulo da cadeia. Os passos vêm por import
   (U7p27 do ADR-0011: antes procuravam-se pelo nome no window). */

import { mountBuildBadge } from "./app/build-info";
import { boot, boot3, boot4, boot5, boot6 } from "./app/boot-steps";
import { boot7 } from "./features/visualizer";
import { i18nBoot } from "./features/i18n";

for (const step of [boot, boot3, boot4, boot5, boot6, boot7, i18nBoot]) step();

/* r23 F1: a build na barra de estado (a versão da app desktop substitui-a quando o bridge a lê) */
mountBuildBadge();

export {};
