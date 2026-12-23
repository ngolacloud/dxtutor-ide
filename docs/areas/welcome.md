# Boas-vindas e walkthroughs

> Parte do `CLAUDE.md`, lida quando a tarefa toca esta área (`features/welcome/`). As regras e os invariantes
> de todo o repositório continuam no `CLAUDE.md` (ADR-0009 H9.6).

## Boas-vindas e walkthroughs (`ui-app/src/features/welcome/`, r23 F6)

Feature tipada e em camadas (governada por A7/A8), no lugar do antigo `features/welcome.ts`: Start (New File,
Open File, Open Folder, **Clone Git Repository…**, Connect to, PairCode) · Recent (o `dx-recent` real; no browser,
nenhuma pasta) · Walkthroughs (Get started, Build — os antigos cartões —, Co-Dev, Project, PairCode, Quality,
Learning Track; sem Cloud) e «Show welcome page on startup» (lido pelo `boot`, `domain/progress.ts`).

- **Sem ruído (2026-12-23):** listas sem moldura, ícones neutros, e «New» só quando no máximo dois guias estão por ver. O painel
  de quem não tem pasta (Explorer, Testing, Run, Infra, Sessions) leva o mesmo botão, `app/open-folder.ts` (`desktop:openFolder`).
- Cada passo de um walkthrough nomeia uma ACÇÃO (`domain/walkthroughs.ts`); a tabela `STEP` do `index.ts` liga-a
  ao ponto de entrada da feature dona. Nada de código em texto (o `WEL.run` do protótipo fazia eval).
- O Clone: o backend constrói o comando (`git_clone_plan` → `git -C <pasta> clone -- <url> <nome>`, a mesma
  validação do `git_clone`: sem URL com ar de opção, sem `ext::`), o diálogo partilhado aprova-o, o
  `audit_record` regista-o antes de correr (sem auditoria não corre) e com o resultado, e a pasta nova abre-se.
- O Project avalia depois desta feature: lê-se por `services.project`. Os comandos «Help: Welcome» e
  «Help: Walkthroughs» estão no `app/commands.ts`.
- **A pasta da última sessão que não volta a abrir** (2026-12-22): no arranque o `bridge.ts` reabre o
  `dx-last-folder`; se falha (movida, apagada, uma pasta temporária), não fica só o toast. O `R.reopenFailed`
  guarda a pasta e o erro, o `dx-last-folder` esvazia-se (não se tenta outra vez) e o evento `dx:reopen-failed`
  põe a página de boas-vindas à frente com o aviso no topo (`.wel-missing`, «Open Folder…» e «Remove from Recent»,
  `welcome:forgetMissing`). O aviso sai quando uma pasta abre (`dx:workspace`). Uma pasta pedida na linha de
  comandos que não abre fica só com o toast.
- Testes: `tests/welcome.test.ts`, `tests/welcome.wiring.test.ts`, `e2e/welcome.e2e.ts` (a aceitação: uma pasta
  recente abre esse workspace) e o passo `clone` do auto-teste desktop (clone real por `file://`).
