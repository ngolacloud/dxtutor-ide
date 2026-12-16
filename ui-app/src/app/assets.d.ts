/* Os .css importados só pelo efeito (`import "./styles.css"`, `app/styles.ts`, o xterm): o Vite junta-os ao bundle.
   Desde o TypeScript 6 um import de efeito sem tipos é erro (TS2882); como o tsconfig não carrega o `vite/client`
   (`types: []`), declara-se aqui só o que se importa. Sem `export`: é uma declaração global. */
declare module "*.css";
