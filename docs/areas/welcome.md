# Boas-vindas e walkthroughs

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/welcome/`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Boas-vindas e walkthroughs (`ui-app/src/features/welcome/`, r23 F6)

Feature tipada e em camadas (governada por A7/A8), no lugar do antigo `features/welcome.ts`: Start (New File,
Open File, Open Folder, **Clone Git Repository…**, Connect to, PairCode) · Recent (o `dx-recent` real; no browser,
nenhuma pasta) · Walkthroughs (Get started, Build — os antigos cartões —, Co-Dev, Project, PairCode, Quality,
Learning Track; sem Cloud) e «Show welcome page on startup» (lido pelo `boot`, `domain/progress.ts`).

- Cada passo de um walkthrough nomeia uma ACÇÃO (`domain/walkthroughs.ts`); a tabela `STEP` do `index.ts` liga-a
  ao ponto de entrada da feature dona. Nada de código em texto (o `WEL.run` do protótipo fazia eval).
- O Clone: o backend constrói o comando (`git_clone_plan` → `git -C <pasta> clone -- <url> <nome>`, a mesma
  validação do `git_clone`: sem URL com ar de opção, sem `ext::`), o diálogo partilhado aprova-o, o
  `audit_record` regista-o antes de correr (sem auditoria não corre) e com o resultado, e a pasta nova abre-se.
- O Project avalia depois desta feature: lê-se por `services.project`. Os comandos «Help: Welcome» e
  «Help: Walkthroughs» estão no `app/commands.ts`.
- Testes: `tests/welcome.test.ts`, `tests/welcome.wiring.test.ts`, `e2e/welcome.e2e.ts` (a aceitação: uma pasta
  recente abre esse workspace) e o passo `clone` do auto-teste desktop (clone real por `file://`).
