# Testes

A vista **Testing**, na barra de actividade, encontra os testes do projecto e corre-os com a ferramenta dele. Reconhece cargo, go, pytest, unittest, vitest, jest e Playwright, entre outros.

![Os testes do projecto no IDE](/img/testes.png)

## Correr

Carrega em correr na vista, ou usa **Tests: Run All (live)** na paleta. O separador **Tests** do painel mostra cada teste a chegar. Um clique numa falha abre a linha onde aconteceu.

A lista **Testes no código** mostra os testes em Rust, Go e Python, um a um. Nas outras linguagens, como JavaScript, corre a suíte com o comando do projecto (por exemplo, `npm test`).

Num projecto Python, os testes correm com o ambiente virtual da pasta (`.venv` ou `venv`). Sem ele, correm com o `python3`.

**Watch** volta a correr os testes quando um ficheiro muda.

## Cobertura, etiquetas e desempenho

- O botão das camadas, num runner, mede a **cobertura**.
- Um projecto com etiquetas deixa correr **só uma etiqueta**.
- Um runner com **benchmarks** corre-os pelo botão do pulso.
- No **Playwright**, o IDE mostra as capturas e os registos que os testes deixaram.

## Quando um teste falha

Pede ao Co-Dev que o corrija, ou usa [`/debug`](./debug#pedir-ajuda-ao-co-dev) para encontrar a causa no depurador.

Detalhes em [Testes](/pt/reference/actions/testing).
