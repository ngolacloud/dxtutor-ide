<script setup>
import { withBase } from 'vitepress'
</script>

# O primeiro projecto, com um só pedido

Descreve o que queres e o Co-Dev cria a pasta, escreve os ficheiros e corre os testes. Tu lês e aceitas. Este vídeo mostra o percurso inteiro.

<video controls preload="metadata" poster="/video/poster.jpg" style="width:100%;aspect-ratio:16/10">
  <source src="/video/primeiro-projecto.mp4" type="video/mp4">
  <track kind="captions" :src="withBase('/video/primeiro-projecto.vtt')" srclang="pt" label="Português" default>
  <track kind="captions" :src="withBase('/video/first-project.en.vtt')" srclang="en" label="English">
</video>

*Gravado na app com um modelo local ([qwen3.5:9b afinado para código](/pt/guide/models#codigo-mais-certo-com-um-modelo-pequeno), no Ollama), sem conta nem custo. As esperas estão aceleradas: na realidade, o Co-Dev levou dez minutos.*

## Antes de começar

- [Instala o dxtutor](/pt/guide/install) e [liga um modelo](/pt/guide/models). Serve um modelo local ou a tua conta.
- Para este exemplo precisas do [Node.js](https://nodejs.org/), que corre os testes, e do Python 3, que serve a página.

## 1. Escreve o pedido

Sem nenhuma pasta aberta, escreve na caixa do Co-Dev:

```text
Cria uma app web para dividir a conta de um restaurante, sem dependências e com código curto.
A pessoa escreve o total, a percentagem de gorjeta e o número de pessoas e vê logo, a cada tecla, quanto paga cada uma, em kwanzas (Kz). Se faltar um valor ou for inválido, vê «Preenche os três campos».
Os ficheiros ficam todos na raiz:
- conta.mjs exporta a função pura dividir(total, gorjeta, pessoas), que devolve um número, ou null se algum valor for inválido;
- index.html e estilo.css desenham um cartão simples e bonito;
- app.mjs, carregado com <script type="module">, importa dividir de ./conta.mjs, lê os campos com addEventListener('input') e mostra o resultado;
- conta.test.mjs testa a função com node:test e node:assert;
- package.json com "test": "node --test" e "start": "python3 -m http.server 3000".
No fim corre npm test.
O requisito tem exactamente esta forma, sem mais títulos:
## RF-1 — Dividir a conta
Critérios:
- Dado…, quando…, então…
```

Carrega em <kbd>Enter</kbd>. O Co-Dev cria uma pasta para o projecto e abre-a. Na primeira vez, o sistema pede-te autorização para a pasta dos projectos.

::: tip Um pedido que dá bom resultado
Diz o que a pessoa faz com a app, o que cada ficheiro contém, como se testa e como arranca. Quanto mais pequeno o modelo, mais isto conta. Termina com «no fim corre os testes», para o resultado ser verificado.
:::

## 2. Aprova o requisito

Antes do código, o Co-Dev escreve o que percebeu em `docs/spec/requirements.md`, com critérios que se podem verificar. Lê-os: é aqui que sai mais barato corrigir um mal-entendido. Aceita o ficheiro e, quando ele perguntar, carrega em **Permitir** para ligar o trabalho a esse requisito.

## 3. Aceita os ficheiros

Cada ficheiro escreve-se à tua frente, no editor. Carrega em **Aceitar todas** na conversa, ou decide bloco a bloco.

![O Co-Dev a escrever um ficheiro, com os botões para aceitar ou rejeitar](/img/rever-blocos.png)

Num projecto acabado de criar isto acontece também no modo Auto, porque ainda não há testes que confirmem o resultado. Vê [Rever as mudanças](/pt/guide/review-changes).

## 4. Corre os testes e a app

O Co-Dev corre os testes no fim do pedido. No vídeo um deles falha, por causa de um arredondamento; ele lê o erro, corrige e volta a correr até passar. Para veres a app:

1. Abre o terminal e escreve `npm start`.
2. Na paleta, escolhe **Pré-visualização: Abrir Localhost…** e a porta 3000.

![A app criada, a correr dentro do dxtutor](/img/preview.png)

## 5. Continua a conversa

Pede a mudança seguinte na mesma conversa, por exemplo «arredonda o valor para cima, ao kwanza». Se não gostares do resultado, `/reverter` repõe os ficheiros como estavam antes do pedido.

## Se o resultado não for o esperado

| O que vês | O que fazer |
|---|---|
| O Co-Dev repete o requisito sem avançar | O formato dos critérios falhou. Pede-lhe uma lista com «- Dado…, quando…, então…» por baixo de «Critérios:», como no exemplo |
| Um teste falha | Pede «corrige o teste que falha e volta a correr». A saída do teste já está na conversa |
| Demora muito | Um modelo local depende da tua máquina. Usa um mais pequeno ou uma conta |

## A seguir

- [Trabalhar com o Co-Dev](/pt/guide/co-dev): os modos e os comandos.
- [Planear um produto](/pt/guide/plan): do requisito às issues, para algo maior.
- [Git](/pt/guide/git): guardar o trabalho e abrir um pull request.
