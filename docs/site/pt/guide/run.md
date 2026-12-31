# Correr o projecto

<kbd>Ctrl</kbd> <kbd>R</kbd> corre o projecto da maneira que ele próprio define. O dxtutor lê a pasta e encontra o dev container, o Compose, o Makefile, o `package.json`, o Cargo, o Go, o Django ou o FastAPI.

1. Carrega em <kbd>Ctrl</kbd> <kbd>R</kbd>.
2. Da primeira vez, escolhe uma das maneiras encontradas. Fica lembrada para esta pasta.
3. Confirma o comando. Só volta a perguntar se ele mudar.
4. <kbd>Shift</kbd> <kbd>F5</kbd> pára.

Para mudar a escolha, usa **Run: Select Configuration…** na paleta.

## Fixar para a equipa

Um `.dxtutor/run.json` no projecto define as configurações e qual é a de omissão:

```json
{
  "default": "run.json:dev",
  "configs": [{ "name": "dev", "command": "npm run dev" }]
}
```

## Ler a saída

O separador **Run log** mostra a saída ao vivo. Filtra por erros, por serviço ou por texto. Um clique em `src/main.rs:4:5` abre o ficheiro nessa linha.

## Ver a página ao lado do código

**Preview: Abrir Localhost…**, na paleta, abre num separador o que um servidor da tua máquina serve.

![A pré-visualização de uma aplicação a correr, dentro do IDE](/img/preview.png)

Na barra desse separador:

- **Escolher** envia ao Co-Dev o elemento em que clicas, com o ficheiro de onde vem.
- **Capturar** envia uma região da página como imagem.

Depois escreves o que queres mudar. Só abre endereços desta máquina; os outros abrem no browser do sistema.

## O terminal

<kbd>Ctrl</kbd> <kbd>&#96;</kbd> abre um terminal da tua shell na pasta do projecto.

Detalhes em [RUN](/pt/reference/actions/runner) e [Pré-visualização](/pt/reference/actions/preview).
