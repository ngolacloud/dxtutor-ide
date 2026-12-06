/* Notas para a documentação oficial da protecção de dados (r23 F4a). Ver `app/notes/types.ts`. */
import type { FeatureNotes } from "../../app/notes/types";

export const PROTECT_NOTES: FeatureNotes = {
  id: "protect",
  title: "Protecção de dados — nenhum segredo sai da máquina",
  summary:
    "O IDE tira os segredos de qualquer pedido a um modelo, troca os dados pessoais por marcadores que a resposta desfaz nesta máquina, verifica cada commit que faz à procura de segredos, mascara-os no terminal e no depurador, e avisa no editor quando um `.tf` guarda um segredo no estado. As regras vivem no backend.",
  code: ["crates/tutor-protect/", "crates/tutor-eval/src/iacfind.rs", "src-tauri/src/commands/protect.rs", "ui-app/src/features/protect/"],
  updated: "2026-12-06",
  actions: [
    {
      title: "Redacção antes de qualquer pedido a um modelo",
      where: ["barra de estado › «N redacted»"],
      what: "Antes de cada pedido ao Co-Dev, ao chat ou ao tutor, os segredos são tirados: os padrões conhecidos (URLs com credenciais, chaves de API…) e os valores dos `.env` da pasta aberta. A barra de estado conta quantos já saíram.",
      howTo: ["Não há nada a fazer: abre a pasta e trabalha. Passa o rato sobre a contagem para ver o total."],
      flow: ["O filtro corre no backend, no último passo antes de enviar; cada pedido que perdeu algum segredo fica no registo de auditoria."],
      covers: ["protect:redact"],
    },
    {
      title: "Dados pessoais como marcadores — o modelo nunca os vê, a resposta recebe-os de volta",
      where: ["barra de estado › «N pseudonimizados»"],
      what: "Antes de cada pedido a um modelo, os dados pessoais do texto — emails, telefones, IBAN, números de cartão, NIF e BI de Angola, CPF e CNPJ do Brasil — são trocados por marcadores estáveis (`{{PII_EMAIL_1_…}}`). O modelo trabalha com o marcador; a resposta, o texto que vai aparecendo e as chamadas de ferramentas recebem os valores verdadeiros nesta máquina, antes de os veres ou de algo correr.",
      howTo: ["Não há nada a fazer. Passa o rato sobre a contagem para ver quantos valores diferentes já foram como marcadores nesta execução."],
      flow: [
        "Corre no backend, no mesmo último passo que tira os segredos, para o Co-Dev, o chat, o tutor e o gateway. O mapa marcador → valor vive só na memória do processo: nunca vai para o disco, para o registo da conversa nem para a auditoria, que só regista os tipos dos valores novos.",
        "Só conta o que se valida: o IBAN pelo mod 97 e o comprimento do país, o cartão pelo Luhn e o emissor, o CPF e o CNPJ pelos dígitos de controlo; o NIF e um número sem o indicativo só ao lado da palavra que diz o que são («NIF», «tel», «telefone»…), e depois em qualquer sítio da mesma execução.",
      ],
      limits: [
        "Os segredos continuam a ser tirados para sempre (`••••`), nunca trocados por marcadores.",
        "O raciocínio assinado do modelo não é tocado, para o pedido seguinte não falhar; nunca tem os valores, porque o modelo nunca os viu.",
        "Ao reabrir a app os marcadores mudam: o primeiro pedido de uma conversa retomada não aproveita a cache do prompt.",
      ],
      covers: ["protect:pseudonymize"],
    },
    {
      title: "Secret scan antes de cada commit",
      where: ["Source Control › Commit", "Commit Composer, lanes, quadro, Co-Dev"],
      what: "Cada commit que a app faz é verificado: um segredo no que vai ser comitado, ou ficheiros como `.env`, `.tfstate` e chaves, bloqueiam-no. O diálogo mostra os achados mascarados.",
      howTo: ["Tira o segredo do código (para uma variável de ambiente ou para o Vault) e comita outra vez.", "Se for mesmo preciso, o diálogo deixa passar um commit com um motivo, que fica registado."],
      flow: ["As regras próprias correm sempre; se o gitleaks estiver instalado, junta-lhes as dele (uma linha que os dois apontam aparece uma vez). A excepção vale um commit durante 2 minutos."],
      limits: ["Um commit feito à mão no teu próprio terminal só passa por aqui com o hook de pre-commit instalado (abaixo)."],
      covers: ["protect:secret-scan"],
    },
    {
      title: "Hook de pre-commit — o mesmo scan nos commits do terminal",
      where: ["paleta: «Protect: Install the Pre-commit Hook…»"],
      what: "Instala no repositório aberto um hook de pre-commit que corre `dxt secret-scan --staged`: as mesmas regras da app, sobre o que o commit leva. Um commit feito num terminal com um segredo ou um `.env` fica bloqueado, com os achados mascarados.",
      howTo: [
        "Instala o `dxt` uma vez, a partir do repositório do dxtutor-ide: `cargo install --path crates/tutor-cli`.",
        "Abre a pasta do projecto, corre o comando na paleta e aprova: o diálogo mostra o ficheiro e o texto exactos que vão ser escritos.",
        "Para o tirar, apaga o ficheiro `pre-commit` da pasta de hooks do repositório.",
      ],
      flow: [
        "O backend descobre a pasta de hooks pelo git (respeita worktrees e `core.hooksPath`), regista a instalação no registo de auditoria antes de escrever o ficheiro, e a UI regista o resultado.",
        "O `dxt secret-scan` usa as regras próprias (mais as do gitleaks, se estiver instalado) e junta os valores secretos dos `.env` do repositório. Sai com 0 (limpo), 1 (achados) ou 2 (não conseguiu correr).",
      ],
      tips: ["`dxt secret-scan --all` verifica o que um `git commit -a` levaria; `--working`, todas as mudanças."],
      limits: [
        "Um hook de pre-commit que não seja do dxtutor (husky, lint-staged…) nunca é substituído: acrescenta-lhe `dxt secret-scan --staged` à mão.",
        "Sem o `dxt` no PATH, o hook bloqueia o commit e diz porquê.",
        "O git deixa saltar qualquer hook com `git commit --no-verify`; o hook não é uma barreira contra quem o quer contornar.",
      ],
      covers: ["protect:hook", "cmd:Protect: Install the Pre-commit Hook…"],
    },
    {
      title: "Segredos mascarados e ficheiros de estado",
      where: ["terminal", "depurador", "editor (`.tf`, `.tfstate`)"],
      what: "A saída do terminal e do programa depurado mostra `••••` no lugar de um segredo conhecido. Um `.tf` com um argumento secreto vindo de uma variável ou de um literal aparece como erro no editor e no Problems. Um `.tfstate` nunca se abre no editor.",
      howTo: ["Num `.tf`, usa argumentos write-only (`password_wo`) ou valores efémeros do Vault, e marca as variáveis secretas `sensitive = true`."],
      flow: ["A máscara do terminal trabalha pedaço a pedaço; os achados de `.tf` vêm do scan do Problems ao gravar."],
      limits: ["Um segredo partido entre duas leituras do terminal pode passar."],
      covers: ["protect:mask", "protect:tfstate"],
    },
  ],
};
