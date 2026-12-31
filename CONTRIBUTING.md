# Contribuir para o dxtutor IDE

*[English version below](#contributing-in-english).*

Obrigado por quereres ajudar. Podes contribuir com código, cursos, documentação, traduções ou um bom relato de um erro.

## Comunicar um erro ou propor uma ideia

Abre uma [issue](https://github.com/ngolacloud/dxtutor-ide/issues). Num erro, diz:

- o sistema operativo e a versão do dxtutor (está na barra de estado);
- os passos para o repetir;
- o que esperavas e o que aconteceu.

Tira chaves, tokens e dados pessoais das capturas e dos logs. Se for uma falha de segurança, não publiques os pormenores: abre uma issue só a pedir um contacto privado.

Antes de uma mudança grande, abre uma issue para combinarmos o caminho.

## Preparar o ambiente

Precisas do Rust estável, do Node.js 22, do git e das [dependências do teu sistema](README.md#pré-requisitos).

```bash
git clone https://github.com/ngolacloud/dxtutor-ide.git
cd dxtutor-ide
git switch develop
npm ci
npm run dev
```

## Fazer a mudança

1. Faz um fork e cria um ramo a partir da `develop`.
2. Lê o [AGENTS.md](AGENTS.md) (regras e fronteiras) e o ficheiro da área em que vais mexer, em [docs/areas](docs/areas).
3. Mantém o PR pequeno e com um só assunto.
4. Acrescenta testes ao que mudaste.

Regras que o CI ou a revisão verificam:

- A interface vive em `ui-app/`. Não edites `ui-app/dist`, `ui/` nem `ui-next/`.
- O domínio não depende do Tauri, do DOM nem da infra-estrutura.
- Código novo nasce tipado, sem `@ts-nocheck`.
- Não regeneres um golden para um teste passar: se o markup mudou sem querer, corrige o código.
- Se mudaste uma acção da interface, actualiza a nota dela em `features/<feature>/notes.ts` e corre `npm run docs:notes`.

## Verificar antes do pull request

| O quê | Comando |
|---|---|
| Tipos e build da interface | `npm run ui:build` |
| Testes da interface | `npm run ui:test` |
| Lint e formatação | `npm run lint` e `npm run format:check` |
| Fronteiras de arquitectura | `npm run arch:check` |
| Formatação do Rust | `cargo fmt --all -- --check` |
| Testes do Rust | `cargo test --workspace` |

O `scripts/verify.sh` corre só o que a tua mudança pede; com `--plan` mostra a lista sem correr nada.

## Abrir o pull request

- Aponta-o para a `develop`, não para a `main`.
- Escreve os commits como os que já existem: `feat(learn): …`, `fix(infra): …`, `docs(site): …`.
- Não ponhas linhas de atribuição a ferramentas de IA nos commits. Podes usar IA, mas respondes pelo código que envias.
- Diz o que mudou, porquê e como o provaste. Se mudou a interface, junta uma captura.

## Escrever um curso

Um curso é um plugin e pode viver no teu próprio repositório. O formato está no [guia para autores](docs/plugins/README.md).

## Licença

O dxtutor IDE tem licença dupla, [MIT](LICENSE-MIT) ou [Apache-2.0](LICENSE-APACHE), à escolha de quem o usa. O código de terceiros incluído no repositório mantém a sua própria licença.

Salvo indicação expressa em contrário, qualquer contribuição que envies de propósito para inclusão no projecto, tal como a define a licença Apache-2.0, fica sob esta licença dupla, sem termos adicionais.

---

## Contributing in English

Thank you for wanting to help. Code, courses, documentation, translations and good bug reports are all welcome. Issues and pull requests in English are fine.

- **Report a bug or suggest an idea** in an [issue](https://github.com/ngolacloud/dxtutor-ide/issues). For bugs, include your operating system, the dxtutor version and the steps to reproduce. Remove keys and personal data. For a security flaw, do not post the details: open an issue asking for a private contact.
- **Before a large change**, open an issue so we can agree on the approach.
- **Set up:** stable Rust, Node.js 22, git and your [system's dependencies](README.md#pré-requisitos). Then clone the repository, run `git switch develop`, `npm ci` and `npm run dev`.
- **Make the change** in a branch from `develop`, small and on a single subject, with tests. Read [AGENTS.md](AGENTS.md) and the file for your area in [docs/areas](docs/areas) first (both in Portuguese).
- **Check it:** run the commands in [the table above](#verificar-antes-do-pull-request), or `scripts/verify.sh` to run only what your change needs.
- **Open the pull request** against `develop`, not `main`. Say what changed, why, and how you tested it; add a screenshot for interface changes. Do not add AI tool attribution lines to commits. You may use AI, but you answer for the code you send.
- **Write a course** as a plugin, in your own repository if you like. See the [authoring guide](docs/plugins/README.md).

### License

dxtutor IDE is dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. Third-party code included in the repository keeps its own license.

Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in the work by you, as defined in the Apache-2.0 license, shall be dual licensed as above, without any additional terms or conditions.
