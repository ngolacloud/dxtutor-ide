# O que falta — a fila única do dxtutor-ide

Escrita em 2026-12-21, com a develop e a main iguais. É por aqui que a skill `/adr` escolhe o trabalho: a primeira
linha da secção 1 é a próxima. O detalhe e o estado de cada fatia vivem na tabela do ADR dela; aqui fica a ordem e o que
a trava. Quem fecha uma fatia tira a linha daqui no mesmo commit em que muda o estado no ADR.

## 1. Prontas a começar (por esta ordem)

| # | Fatia | ADR | O que é | Ainda por fazer se |
|---|---|---|---|---|
| 0 | L2 → L4 | [0020](ADR-0020-codev-conduz-o-f5.md) | O Co-Dev conduz o F5: o ciclo inteiro, «investiga daqui», hover e `setVariable` (pedido do dono, 2026-12-22, passa à frente) | a linha do ADR |
| 1 | B8 | [0012](ADR-0012-backend-limpo.md) | A base do Project ainda falha na primeira abertura com o disco saturado | três auto-testes simultâneos com a máquina carregada dão `database is locked` |
| 2 | U7p20 | [0011](ADR-0011-fecho-da-ui-limpa.md) | O `log` (canal Output) sai do `window`; o `features/shell.ts` deixa de publicar | `grep -n "window, { log }" ui-app/src/features/shell.ts` responde |
| 3 | U7p16b | 0011 | `commit`, `checkout`, `gfStart`, `gfFinish`, `stOf`, `openGraph` saem do `window` | `docs/areas/scm.md` tem «O que falta (U7p16b)» |
| 4 | U7p21 → U7p27 | 0011 | As outras globais, dono a dono (81 hoje) | `bash scripts/ui-metrics.sh` dá mais de 0 globais |
| 5 | B6b, B6c | [0012](ADR-0012-backend-limpo.md) | Os `style="…"` das vistas SEM golden (291 no total hoje) | a métrica B6 do `ui-metrics.sh` |
| 6 | C2e → C2h | 0011 | Os textos por chave, módulo a módulo (570 pares hoje) | a métrica U6 do `ui-metrics.sh` |
| 7 | P4b | [0014](ADR-0014-project-backlog-colaboracao.md) | O quadro Tasks passa a vista sobre o Project e sai o `tasks.sqlite3` | `grep -n board_load src-tauri/src/lib.rs` responde |
| 8 | B5a, B5c | 0012 | Partir o `lsp.rs` (3361 linhas) e o `codev_review.rs` (1848) | `wc -l` acima de 1500 |
| 9 | B5b | 0012 | Partir o `board.rs` (2369), depois da P4b, que lhe tira código | idem |
| 10 | P5 | 0014 | Exportar e importar o Project em `.dxtutor/board.json` | não há comando de exportação na `IPC-MATRIX.md` |
| 11 | P6, P7 | 0014 | Comentários do Co-Dev nas linhas do diff de um PR; `ltAsk`/`agentStory` e os limites I8 | a linha do ADR |
| 12 | O5 | [0015](ADR-0015-platform-sre.md) | Terragrunt no pipeline de IaC (com um `terragrunt` falso nos testes) | `git grep -il terragrunt crates` vazio |
| 13 | G1 → G9 | [0018](ADR-0018-lacunas-da-ui.md) | As funcionalidades que o levantamento da UI deixou por fazer | a linha do ADR |

## 2. À espera de uma decisão do dono

Uma pergunta de cada vez, com a recomendação primeiro. Nada disto se começa sem resposta escrita no ADR.

| Pergunta | Trava | Recomendação |
|---|---|---|
| Os goldens podem mudar de `style="margin-left:auto"` para `class="u-mla"`? Cada diff mostra-se antes | B6d → B6j, e depois a B7 (`style-src 'self'`) | Sim: a aparência fica igual, prova-se pelos estilos calculados no Chromium |
| Onde vivem os desenhos dos Studios (Q6)? | P1 (0014) | `.dxtutor/` no projecto, versionado com o código |
| Pode instalar-se o `debugpy` e o `dlv` na máquina de desenvolvimento? | D1 → D3 ([0016](ADR-0016-depurador-python-go.md)) | Sim, num venv e em `~/go/bin`, sem tocar no sistema |
| Que lints do `clippy` contam na revisão do candidato, e a revisão compila-o? | S6.2b ([0013](ADR-0013-seguranca-residual.md)) | Uma lista fechada, a compilar só dentro da sandbox e sem rede |
| Em que registo se publica a imagem do `dx-secret-check`? | O6 (0015) | O mesmo GHCR das imagens dos cursos |
| O que é um «golden path» neste produto? | O7 (0015) | Um modelo do Novo projecto com o pipeline e o deploy já ligados |
| Por que ordem se convertem os cursos que faltam em lições? | [0019](ADR-0019-cursos-em-licoes.md) | C#, Kotlin, C++, SQL, Swift; depois Django e Docker |
| O agente da conta pode usar as acções do `ide` que mudam algo e o `backlog_propose`, pela aprovação da janela? E o diff do turno? | as fatias depois da A2d ([0010](ADR-0010-ia-pela-conta-da-pessoa.md), «Paridade com o agente v2») | Só leitura até a A6.5 mostrar que o agente usa o `ide`; depois o `backlog_propose` primeiro; o diff do turno já |
| Os termos da Anthropic, da Google e da OpenAI permitem o motor «a tua conta» numa versão publicada? | A0 ([0010](ADR-0010-ia-pela-conta-da-pessoa.md)) | Ler as três páginas; até lá fica atrás do interruptor experimental |
| O rascunho da versão v0.8.0 publica-se ou é substituído? | a próxima versão | Substituir por uma versão nova a partir da main: o rascunho é de 2026-12-16 |
| O TLS passa do `ring` para o `aws-lc`? | nada, por agora | Esperar: o `ring` só está marcado como a descontinuar |

## 3. Provas ao vivo que só o dono corre

As listas estão no fim de cada ADR. Precisam de conta, crédito ou hardware; o resultado escreve-se com a data.

- **0010:** A6 (as CLIs reais, com a conta da pessoa), que mede o que a A3 precisa — a A6.5 diz se o Claude Code edita
  pela ferramenta dele depois do contexto do IDE e se a revisão da shell o apanha; A5 (Co-Dev com um modelo pago).
- **0014:** P8, o PairCode em duas máquinas.
- **0015:** OIDC e credenciais dinâmicas do Vault, canary e blue-green num cluster de staging, revisão de um PR de infra
  real, infracost com chave.
- **0013:** a corrida real do `pip-audit` e do `osv-scanner`.

## 4. Travado por terceiros

- **crossterm 0.29 e ratatui 0.30:** à espera de um `tui-textarea` compatível (o 0.7.0 prende os antigos).
- **Tauri 2.13:** regressão medida (a pré-visualização falha e um arranque fica preso). Fica-se no 2.12; o
  `.github/dependabot.yml` já o ignora. Volta a medir-se com um `wry` novo.
- **G10, G11 (0018):** o flame graph precisa de `perf` autorizado na máquina; os logs das clouds, de contas reais.

## 5. Adiado de propósito

On-call e alertas, custo e inventário da cloud, CloudTrail, catálogo e GitOps com Argo CD: faltam fontes de dados reais e
o dono decidiu não as inventar (Q9 e Q10 do `docs/v2/AUDIT-r23.md`).
