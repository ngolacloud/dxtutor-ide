# ADR-0019 — Os cursos que faltam em lições interactivas

- **Estado:** proposto (2026-12-21); a ordem dos cursos é do dono
- **Data:** 2026-12-21
- **Decisor:** responsável do projecto
- **Relacionado:** ADR-0005 (plugins de curso), ADR-0008 (devcontainer), `docs/areas/learn.md`, `docs/plugins/README.md`

## Contexto

Rust, Go, Python, TypeScript e Java têm todas as unidades em lições (`[[unit.step.lesson]]`: texto, código que corre,
falhas, traços, perguntas). Os outros plugins existem, avaliam os exercícios, e ainda estão no formato antigo.

## Decisão

1. O mesmo formato e o mesmo método dos cinco feitos: 5 a 6 unidades por PR, os passos antigos mantêm o id e o progresso.
2. O conteúdo é nosso. O `aprenderust.dev` é referência de estrutura, nunca de texto.
3. Cada bloco que corre é provado pelo `dxtutor-grade --check` no contentor do curso; texto em inglês e em pt-AO.
4. Publicar um plugin é uma ordem do dono, e só o curso que mudou.

## Fatias

| Id | Curso | Unidades | Estado |
|---|---|---|---|
| K1 | C# | 34 | por fazer |
| K2 | Kotlin | 34 | por fazer |
| K3 | C e C++ | 34 | por fazer |
| K4 | SQL | 34 | por fazer |
| K5 | Swift | 34 | por fazer |
| K6 | Django | 9 | por fazer |
| K7 | Docker e Podman | 10 + 10 | por fazer |
| K8 | Kubernetes | 18 | por fazer |
| K9 | Dxjs, Seiva e Delonix | 12 + 7 + 9 | por fazer |
| K10 | Odoo | 30 | por fazer |

## Validação

`npm run ui:test`, `cargo test -p tutor-core lesson`, `-p tutor-grade`, o e2e `learn-lesson` e a validação estrita do
plugin (`docs/plugins/README.md`).

## Riscos

O que já custou tempo: um programa que lança uma excepção num bloco `run` falha a unidade; uma saída com acentos pode
mudar com a língua do contentor; no Java, a primeira classe do ficheiro é a que corre.
