/* ═════════ feature `agents` — domínio da configuração (ADR-0010 C1, puro) ═════════
   O que o ecrã das Definições mostra de cada agente que fala ACP: o estado (não instalado, sem o adaptador, instalado,
   precisa de entrar, pronto, falhou), o que falta instalar e as escolhas da pessoa (o modelo). Os factos vêm do
   backend (`agents_detect`, `agents_check`, `agents_acp_test`); aqui só se lêem. Sem DOM, sem window, sem Tauri. */

import type { AgentCli } from "./agents";

/** O comando do fabricante que instala um programa: a página dele e se pode correr aqui. */
export interface Recipe {
  source: string;
  /** o programa de que precisa (`npm`, `curl`, `brew`) */
  needs: string;
  available: boolean;
  /** onde está esse programa */
  runner?: string;
  /** a versão principal do Node.js mais antiga que o pacote aceita */
  node?: number;
}

/** O que o programa do agente diz de si (`agents_check`). */
export interface AgentCheck {
  agent: string;
  version: string | null;
  /** `null`: o fabricante não documenta como o perguntar, ou não respondeu */
  signedIn: boolean | null;
}

export interface AgentOption {
  id: string;
  name: string;
  category: string;
  current: string;
  values: { value: string; name: string; description?: string }[];
}

/** O que o teste de ligação aprendeu (`agents_acp_test`): nenhum pedido foi ao modelo. */
export interface AgentTest {
  agent: string;
  name: string | null;
  version: string | null;
  signedIn: boolean | null;
  opened: boolean;
  message: string | null;
  methods: { id: string; name: string }[];
  options: AgentOption[];
}

/** O que se sabe de um agente até agora. */
export interface Known {
  check?: AgentCheck;
  test?: AgentTest;
  /** o teste falhou: as palavras do erro */
  error?: string;
}

export type SetupState = "missing" | "adapter" | "failed" | "signIn" | "ready" | "installed";

/** O estado de um agente. O teste vale mais do que o estado que o programa diz: é a ligação que o Co-Dev usa. */
export function setupState(cli: AgentCli, k: Known = {}): SetupState {
  if (!cli.acp?.found) return cli.found && cli.acp?.program !== cli.program ? "adapter" : "missing";
  if (k.error) return "failed";
  const signedIn = k.test?.signedIn ?? k.check?.signedIn ?? null;
  if (signedIn === false) return "signIn";
  return signedIn || k.test?.opened ? "ready" : "installed";
}

export type InstallPart = "cli" | "acp";

/** Uma instalação que a pessoa pode pedir. */
export interface InstallStep {
  part: InstallPart;
  program: string;
  command: string;
  recipe: Recipe | null;
}

/** O que falta instalar, por ordem: o programa do fabricante (é nele que se entra na conta) e o adaptador ACP. */
export function installSteps(cli: AgentCli): InstallStep[] {
  if (cli.own) return []; // C3: o programa é da pessoa
  const out: InstallStep[] = [];
  if (!cli.found) out.push({ part: "cli", program: cli.program, command: cli.install, recipe: cli.recipe ?? null });
  const a = cli.acp;
  if (a && !a.found && a.install !== cli.install) out.push({ part: "acp", program: a.program, command: a.install, recipe: a.recipe ?? null });
  return out;
}

/** O programa de `part` está instalado? */
export const partFound = (cli: AgentCli, part: InstallPart): boolean => !!(part === "cli" ? cli.found : cli.acp?.found);

/** Os agentes do ecrã: os que falam ACP, os instalados primeiro (cada grupo pela ordem do catálogo). */
export function setupOrder(clis: AgentCli[]): AgentCli[] {
  const acp = clis.filter((c) => c.acp);
  const here = (c: AgentCli): boolean => !!(c.found || c.acp?.found);
  return [...acp.filter(here), ...acp.filter((c) => !here(c))];
}

/** As escolhas depois de mudar uma (`""`: volta à do agente). */
export function withChoice(chosen: Record<string, string>, option: string, value: string): Record<string, string> {
  const next = { ...chosen };
  if (value) next[option] = value;
  else delete next[option];
  return next;
}

/** O que a linha escrita passa a correr (`agents_own_save`): o backend dá o comando exacto a aprovar. */
export interface OwnPlan {
  id: string;
  command: string;
  saved: boolean;
}

/** C3: o que a pessoa escreveu, partido pelos espaços. Não há aspas nem shell: um argumento com espaços não se aceita,
 *  para a linha aprovada ser a que corre. */
export function ownLine(text: string): { program: string; args: string[] } | null {
  const [program, ...args] = text.trim().split(/\s+/);
  return program ? { program, args } : null;
}
