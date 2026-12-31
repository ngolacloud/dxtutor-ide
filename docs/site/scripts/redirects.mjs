/* Os endereços que o site teve em português na raiz (até à 0.10.0), com a página de agora. Cada um fica como uma página
   que leva à portuguesa (`/guia/instalar` → `/pt/guide/install`), porque já estão em releases, no README e em ligações
   de outros. As páginas de acções (`/referencia/accoes/<id>`) guardam o nome. */
export const MOVED = {
  "guia/visao-geral": "guide/overview", "guia/ecossistema": "guide/ecosystem", "guia/funcionalidades": "guide/features",
  "guia/instalar": "guide/install", "guia/primeiro-projecto": "guide/first-project", "guia/interface": "guide/interface",
  "guia/modelos": "guide/models", "guia/co-dev": "guide/co-dev", "guia/rever-mudancas": "guide/review-changes",
  "guia/planear": "guide/plan", "guia/varios-agentes": "guide/multiple-agents", "guia/paircode": "guide/paircode",
  "guia/estender": "guide/extend", "guia/editar": "guide/edit", "guia/linguagens": "guide/languages", "guia/git": "guide/git",
  "guia/correr": "guide/run", "guia/depurar": "guide/debug", "guia/testes": "guide/tests", "guia/project": "guide/project",
  "guia/learning-track": "guide/learning-track", "guia/ops": "guide/ops", "guia/seguranca": "guide/security",
  "referencia/atalhos": "reference/shortcuts", "referencia/ficheiros": "reference/files", "referencia/problemas": "reference/troubleshooting",
  "referencia/accoes/index": "reference/actions/",
};

export const redirectPage = (to) => `<!doctype html>
<html lang="pt-AO"><head><meta charset="utf-8"><title>dxtutor IDE</title>
<meta http-equiv="refresh" content="0; url=${to}"><link rel="canonical" href="${to}"><meta name="robots" content="noindex">
</head><body><p><a href="${to}">Esta página mudou de endereço</a></p></body></html>
`;
