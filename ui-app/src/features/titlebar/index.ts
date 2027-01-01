/* ═════════ dxtutor IDE — feature: a barra de título é nossa ═════════
   A app corre sem a moldura do sistema (`decorations: false` no `tauri.conf.json`), como o
   Antigravity e o VS Code: minimizar, maximizar/restaurar e fechar são os três botões finos à
   direita da barra de título, arrastar a janela é arrastar a barra, e a janela agarra-se pelas
   arestas por oito pegas finas na moldura — nada depende de a moldura do sistema estar lá.

   Raiz de composição: o caso de uso recebe a janela (`infrastructure/frame`) e a vista; a UI liga os
   três `data-action="win:…"` ao despachante partilhado e o rato às pegas. No browser não há janela:
   `mount()` não faz nada e nenhum botão aparece. */

import { toast } from "../../core";
import { dxr } from "../../app/dxr";
import { translator } from "../../app/i18n";
import { services } from "../../app/services";
import { makeFrameControls } from "./application/frame-controls";
import { tauriFrame } from "./infrastructure/frame";
import { bindFrameActions } from "./ui/actions";
import { mountFrame, mountNative, setFrameMaximized } from "./ui/view";
import { TITLEBAR_MESSAGES } from "./ui/messages";

const t = translator(TITLEBAR_MESSAGES);

export const frameControls = makeFrameControls({
  frame: tauriFrame(),
  view: { mount: mountFrame, setMaximized: setFrameMaximized, mountNative },
  notifier: { toast },
  copy: (key, params) => t(key, params),
});

/* fechar a janela pelo teclado ou pelo menu: primeiro o Auto Save acaba de gravar */
if (tauriFrame().available()) {
  services.frame = {
    async close() {
      const d = dxr();
      d?.flush?.();
      await d?.idle?.();
      await frameControls.run("close");
    },
  };
}
bindFrameActions(frameControls);
void frameControls.mount();
