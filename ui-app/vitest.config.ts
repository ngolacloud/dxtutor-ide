import { availableParallelism } from "node:os";
import { defineConfig } from "vite";

// Fase 0 do refactor Co-Dev (rede de segurança): corre os testes de caracterização
// e os goldens sobre o código REAL de app.ts/core.ts/features/*.ts, sem os reescrever.
// O projecto-exemplo sobre o qual os goldens desenham é uma fixture de teste
// (tests/fixtures/sample-workspace.ts), aplicada pelo harness (ADR-0006, R1a).
// Fuso horário fixo: os goldens mostram horas locais (ex.: o transcript do Co-Dev) e foram
// gravados em UTC+1. Sem isto, uma máquina ou runner de CI noutro fuso (UTC) desenha
// «10:00» em vez de «11:00» e o golden falha sem o código ter mudado. Definido aqui, antes
// de os workers arrancarem, para que todos o herdem.
process.env.TZ = "Africa/Luanda";

export default defineConfig({
  root: import.meta.dirname,
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
    isolate: true,
    // No máximo 6 workers (medido em 2026-12-03, 22 CPUs partilhadas com outras sessões): cada ficheiro volta a avaliar
    // a app inteira no 1.º bootApp, e com ~21 workers esse arranque passava de ~1,2 s para 11–20 s (mediana 10,9 s) e
    // dava 16–26 falhas por tempo limite. Com 6: 0 falhas com carga 47 e a mesma duração (124–149 s). Mais workers só
    // disputam a CPU e o processo principal que serve o código transformado. O CI (4 CPUs) fica com os 3 de sempre.
    maxWorkers: Math.max(1, Math.min(6, availableParallelism() - 1)),
    // os goldens e os testes de integração arrancam a app inteira (harness.ts): ~4-5 s com
    // a máquina carregada — o limite de 5 s por omissão dava falsos negativos (ADR-0004, U4c)
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
