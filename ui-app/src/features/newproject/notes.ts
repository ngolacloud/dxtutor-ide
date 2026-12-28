/* Notas para a documentação oficial do New Project. Ver `app/notes/types.ts`. */

import type { FeatureNotes } from "../../app/notes/types";

export const NEWPROJECT_NOTES: FeatureNotes = {
  id: "newproject",
  title: "Novo projecto: um projecto completo a partir dos templates do Delonix",
  summary:
    "Cria um projecto novo já completo — código, testes, Dockerfile, compose, CI, ADRs, runbooks e dotfiles — a partir dos mesmos templates do `delonix init -t` (Rust, Go, Node.js, FastAPI, Django, NestJS, Next.js, Laravel, nginx, Apache httpd, HAProxy, Odoo e WordPress), e abre-o logo como o teu workspace.",
  code: ["crates/tutor-scaffold/src/lib.rs", "src-tauri/src/commands/scaffold.rs", "templates/projects/", "scripts/sync-delonix-templates.sh", "ui-app/src/features/newproject/"],
  updated: "2026-12-25",
  actions: [
    {
      title: "Criar um projecto novo",
      where: ["Boas-vindas › Começar › Novo projecto…", "menu File › New Project…", "paleta › File: New Project…"],
      what: "Abre um diálogo com um cartão por template, agrupados em Linguagens, Frameworks, Servidores web e Aplicações. Escolhes um, dás o nome, a pasta onde fica e a versão, e o projecto é criado e aberto como workspace.",
      howTo: [
        "Abre o Novo projecto e escolhe o cartão (por exemplo, FastAPI).",
        "Escreve o nome (letras minúsculas, dígitos e hífenes), confirma a pasta onde fica e a versão.",
        "Num template com dependências, a caixa «Instalar as dependências» vem ligada, com o comando (`pnpm install`, `uv sync`, `cargo fetch`, `go mod download`, `composer install`). Desliga-a para criar sem ir à rede: fica só o lockfile.",
        "Carrega em «Criar projecto» e confirma no diálogo, que mostra exactamente o que vai acontecer e o comando da instalação.",
        "Enquanto cria, o diálogo mostra cada fase — escrever os ficheiros, gerar os segredos, instalar as dependências (com a saída), git init e o primeiro commit, abrir como workspace — com o seu estado.",
        "O projecto abre-se como o teu workspace; as fases ficam à vista com o resumo do git e das dependências.",
      ],
      flow: [
        "Os templates são os do Delonix (`bins/delonix/templates`), copiados por `scripts/sync-delonix-templates.sh` para `templates/projects/` (o commit de origem fica em `SOURCE`) e embutidos no binário pelo crate `tutor-scaffold`.",
        "`project_new_plan` valida o nome (uma etiqueta DNS), a versão (as do `template.meta`) e a pasta (nova ou vazia), e diz o que vai acontecer; não escreve nada.",
        "`project_new` substitui os tokens (`__NAME__`, `__MODULE__`, `__PORT__`, `__TLS_PORT__`, `__TEMPLATE_VERSION__`, `__DISTROLESS_REGISTRY__`) nos conteúdos e nos caminhos, escreve o `.env` (0600) com segredos aleatórios a partir do `.env.tmpl`, instala as dependências com o gestor do template (o comando é do backend, `tutor_scaffold::install_command`, que escreve também o lockfile — ou, com a instalação desligada, só gera o lockfile), faz `git init` em `main` e o commit `chore: scaffold`. Fica no registo de auditoria do projecto novo, antes e com o resultado.",
        "Cada fase chega à UI enquanto acontece (`scaffold://progress`) e a saída da instalação linha a linha (`scaffold://output`, as últimas 400 linhas); a instalação corre no seu grupo de processos e pára aos 15 minutos.",
      ],
      tips: ["O `.env` nunca entra no commit (o `.gitignore` do template exclui-o); os segredos são só deste projecto."],
      limits: [
        "Só na app desktop.",
        "O certificado local dos templates com HTTPS (pasta `tls/`) não é gerado: cria-o com `scripts/tls.sh` ou com o `delonix init`.",
        "Sem o gestor de pacotes (uv, pnpm, cargo, go, composer) instalado, a fase de instalação salta e o resumo diz que comando correr.",
        "A instalação não se cancela a meio: pára sozinha aos 15 minutos.",
      ],
      covers: ["welcome:newProject", "newproject:pick", "newproject:create", "newproject:parent", "newproject:install"],
    },
    {
      title: "Criar um serviço pronto para deploy (golden path)",
      where: ["Novo projecto › Prontos para deploy › um dos cartões «…, ready to deploy»"],
      what: "Um serviço em Go, Rust, Node.js, FastAPI, NestJS, Next.js, Django ou Laravel, já com o caminho até à produção ligado: o pipeline que publica e assina a imagem, os manifestos do Kubernetes e a configuração do deploy guiado. O Django e o Laravel trazem também a base de dados SQLite num volume.",
      howTo: [
        "Escolhe o cartão da tua linguagem e escreve, além do nome, o utilizador ou a organização do GitHub onde vai ficar o repositório.",
        "Cria o repositório no GitHub com o mesmo nome e empurra a `main`: o fluxo `image` verifica, publica em `ghcr.io` e assina.",
        "O resumo dessa execução dá o comando (`sh scripts/use-image.sh …`) que põe a imagem no manifesto; faz o commit, abre o pull request e pede a aprovação.",
        "Depois do merge, faz o deploy guiado para Staging e para Production. O ficheiro `docs/golden-path.md` do projecto tem o caminho inteiro.",
      ],
      flow: [
        "É o template do Delonix (`templates/projects/<nome>`) com os ficheiros de `templates/golden` por cima (os comuns em `_common` e os do template); os do Delonix não mudam.",
        "O `.dxtutor/deploy.json` só aceita imagens assinadas pelo fluxo `image` da `main` desse repositório (cosign, sem chave para guardar).",
        "A imagem vai sempre por digest: uma tag podia mudar depois de o deploy estar aprovado.",
      ],
      limits: [
        "O Django e o Laravel só arrancam em produção com a chave deles no Vault, lida pelo cluster para um segredo com o nome do projecto. O `docs/golden-path.md` diz como.",
        "No Django e no Laravel há um pod só e cada deploy pára o serviço por instantes: dois pods escreviam no mesmo ficheiro SQLite. Não há canary nem blue-green.",
        "Ninguém faz cópias de segurança do volume dos dados: isso é teu.",
        "A imagem é para nós amd64 (a do Go também para arm64). Para outra arquitectura muda-se o `PLATFORMS` do fluxo `image`.",
        "O IDE não cria o repositório no GitHub nem protege a `main`: isso é teu.",
        "O cluster tem de poder descarregar a imagem: torna o pacote público ou dá um pull secret ao namespace.",
        "Vault, orçamento de erro e janelas de mudança ficam por ligar, e a produção pede um motivo enquanto não estiverem.",
      ],
      covers: ["newproject:owner"],
    },
  ],
};
