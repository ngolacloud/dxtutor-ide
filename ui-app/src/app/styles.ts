/* ═════════ estilos da app (ADR-0004, U6a) ═════════
   O styles.css (servido do public/) partiu-se por dono: os tokens em app/styles/theme.css, a base partilhada
   em app/styles/base.css, a moldura em features/shell.css e cada feature no seu ficheiro, junto do código.
   ESTA LISTA É A ORDEM DA CASCATA: o Vite junta o CSS pela ordem dos imports. Foi escolhida para que nenhuma
   regra mude de efeito — cada par de regras que trocou de ordem foi analisado (mesma especificidade,
   propriedade em comum e sujeito que pode coincidir) e os estilos computados de todos os elementos, em 44
   estados da app, ficaram iguais aos do styles.css. Uma regra nova vai para o ficheiro do dono; se depender
   de ganhar a outra regra com a mesma especificidade noutro ficheiro, a ordem daqui conta.
   O codev/harness.css (separador «Co-Dev run») vem logo a seguir aos tokens, ANTES da base: a raiz do
   separador era `.hx` e apanhava o `<div class="rowline hx">` da página Team (reportado no ADR-0004, U6a).
   Desde o merge da A6 a raiz é `.hx-run` e a colisão acabou; a posição fica onde estava (já não decide nada). */
import "./styles/theme.css";
import "../features/codev/harness.css";
import "./styles/base.css";
import "../features/shell.css";
/* a camada que modifica a moldura (visibilidades, lado da barra lateral, Zen): depois dela, de propósito */
import "../features/layout/styles.css";
import "../features/explorer.css";
import "../features/editor.css";
import "../features/lsp/styles.css";
import "../features/terminal.css";
import "../features/diagnostics.css";
import "../features/codev/styles.css";
/* as Definições: afinam o .page/.pcard/.sub do base.css */
import "../features/codev/settings.css";
import "../features/project/styles.css";
import "../features/diff/styles.css";
import "../features/welcome/styles.css";
import "../features/newproject/styles.css";
import "../features/palette.css";
import "../features/notifications.css";
import "../features/scm/styles.css";
import "../features/scm/graph.css";
import "../features/studio.css";
/* o Studio de arquitectura: afina as regras .st-* do studio.css, por isso depois delas */
import "../features/arch/styles.css";
import "../features/board/styles.css";
import "../features/learn/styles.css";
import "../features/ext/styles.css";
import "../features/stack.css";
import "../features/infra/styles.css";
import "../features/team.css";
import "../features/tasks.css";
/* o changelog afina linhas .scm-row/.scm-grp do Source Control: depois dele, com o prefixo cl- */
import "../features/changelog.css";
import "../features/debug/styles.css";
import "../features/codereview/styles.css";
import "../features/visualizer/styles.css";
import "../features/panel/styles.css";
/* A6: o pane Testing (runners, resultados, histórico); tudo sob #pane-test, a posição não decide nada */
import "../features/testing/styles.css";
/* A8: o «Under the hood» e o traço reais (prefixo hd-); a posição não decide nada */
import "../features/hood/styles.css";
/* A9: o separador Ops (prefixo ops-); a posição não decide nada */
import "../features/ops/styles.css";
import "../features/vault/styles.css";
import "../features/deploy/styles.css";
/* feature comments: o botão de comentar na margem do editor e a caixa «Start discussion» (só classes cmt-*, a posição não decide nada) */
import "../features/comments/styles.css";
/* A10: Dependencies e Onboarding (prefixo cb-); a posição não decide nada */
import "../features/codebase/styles.css";
/* Multi Co-Dev fase 4: o painel «Rever e integrar» (prefixo ig-, por cima de tudo menos o #approval); a posição não decide nada */
import "../features/integration/styles.css";
/* o RUN (R3): o separador «Run log» (prefixo rl-); a posição não decide nada */
import "../features/runner/styles.css";
/* os agentes externos: a faixa «Agentes» e o terminal de cada um (prefixo agx-); a posição não decide nada */
import "../features/agents/styles.css";
import "../features/sessions/styles.css";
/* a pré-visualização localhost (prefixo pv-); a posição não decide nada */
import "../features/preview/styles.css";
import "../features/quota/styles.css";
import "../features/costs/styles.css";
import "../features/workflow/styles.css";
import "../features/help/styles.css";
import "../features/update/styles.css";
import "../features/worktrees/styles.css";
import "../features/inbox/styles.css";
import "../features/schedules/styles.css";
import "../features/jump/styles.css";
/* as utilitárias ganham pela prioridade (!important), não pela posição */
import "./styles/util.css";
