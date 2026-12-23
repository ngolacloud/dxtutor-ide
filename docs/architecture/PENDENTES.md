# O que falta — a fila única do dxtutor-ide

Escrita em 2026-12-21, com a develop e a main iguais. É por aqui que a skill `/adr` escolhe o trabalho: a primeira
linha da secção 1 é a próxima. O detalhe e o estado de cada fatia vivem na tabela do ADR dela; aqui fica a ordem e o que
a trava. Quem fecha uma fatia tira a linha daqui no mesmo commit em que muda o estado no ADR.

## 1. Prontas a começar (por esta ordem)

| Fatia | O que é | Ainda por fazer se |
|---|---|---|
| B6e → B6j ([0012](ADR-0012-backend-limpo.md)) | Os `style="…"` das vistas com golden passam a classes, uma vista por fatia: Code review, quadro, infra, Co-Dev, visualizador, Source Control e o depurador. O dono aprovou a troca; cada diff mostra-se antes | `scripts/ui-metrics.sh` dá mais de 0 na linha «(B6)» |
| B7 ([0012](ADR-0012-backend-limpo.md)) | `style-src 'self'` no CSP, depois da B6j | o `tauri.conf.json` ainda tem `'unsafe-inline'` no `style-src` |

O resto espera por uma resposta do dono (secção 2) ou por uma prova ao vivo (secção 3). Uma resposta da secção 2 traz a
fatia dela para aqui.

## 2. À espera de uma decisão do dono

Uma pergunta de cada vez, com a recomendação primeiro. Nada disto se começa sem resposta escrita no ADR.

| Pergunta | Trava | Recomendação |
|---|---|---|
| Onde vivem os desenhos dos Studios (Q6)? | P1 (0014) | `.dxtutor/` no projecto, versionado com o código |
| Que lints do `clippy` contam na revisão do candidato, e a revisão compila-o? | S6.2b ([0013](ADR-0013-seguranca-residual.md)) | Uma lista fechada, a compilar só dentro da sandbox e sem rede |
| Em que registo se publica a imagem do `dx-secret-check`? | O6 (0015) | O mesmo GHCR das imagens dos cursos |
| O que é um «golden path» neste produto? | O7 (0015) | Um modelo do Novo projecto com o pipeline e o deploy já ligados |
| Por que ordem se convertem os cursos que faltam em lições? | [0019](ADR-0019-cursos-em-licoes.md) | C#, Kotlin, C++, SQL, Swift; depois Django e Docker |
| O agente da conta pode usar as acções do `ide` que mudam algo e o `backlog_propose`, pela aprovação da janela? | as fatias depois da A2d ([0010](ADR-0010-ia-pela-conta-da-pessoa.md), «Paridade com o agente v2») | Só leitura até a A6.5 mostrar que o agente usa o `ide`; depois o `backlog_propose` primeiro |
| Os termos da Anthropic, da Google e da OpenAI permitem o motor «a tua conta» numa versão publicada? | A0 ([0010](ADR-0010-ia-pela-conta-da-pessoa.md)) | Ler as três páginas; até lá fica atrás do interruptor experimental |
| O rascunho da versão v0.8.0 publica-se ou é substituído? | a próxima versão | Substituir por uma versão nova a partir da main: o rascunho é de 2026-12-16 |
| O TLS passa do `ring` para o `aws-lc`? | nada, por agora | Esperar: o `ring` só está marcado como a descontinuar |

## 3. Provas ao vivo que só o dono corre

As listas estão no fim de cada ADR. Precisam de conta, crédito ou hardware; o resultado escreve-se com a data.

- **0010:** A6 (as CLIs reais, com a conta da pessoa; a A6.7 é uma linha por agente do ecrã das Definições), que mede o que a A3 precisa — a A6.5 diz se o Claude Code edita
  pela ferramenta dele depois do contexto do IDE e se a revisão da shell o apanha; A5 (Co-Dev com um modelo pago).
- **0014:** P8, o PairCode em duas máquinas.
- **0015:** a O5 com um `terragrunt` real; OIDC e credenciais dinâmicas do Vault, canary e blue-green num cluster de staging, revisão de um PR de infra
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
