/* ═══════════ Co-Dev — domínio: o `/workflow` (ADR-0022) ═══════════
   `/workflow <pedido>` abre uma conversa que desenha os workflows do projecto: o backend expande o comando no método e
   dá-lhe a ferramenta `workflow_propose`. O desenho aparece no separador «Workflow»; nada vale antes do «Aceitar». PURO. */

/** Is this message the `/workflow` command? */
export const workflowCommand = (text: string): boolean => /^\/workflow(\s|$)/.test(text.trim());
