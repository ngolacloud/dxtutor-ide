import { describe, expect, it } from "vitest";
import { bootApp, store } from "./harness";

/* O `composeServices` lê o docker-compose.yml do projecto pela indentação (2 espaços o serviço, 4 as chaves dele, 6 as
 * portas e as dependências). Fixa o que ele tira, para que reescrever as regex (ADR-0011 C3g) não mude nada. */

const COMPOSE = `name: shop
services:
  db:
    image: postgres:16
    healthcheck:
      test: ["CMD", "pg_isready"]
  api:
    build: ./api
    ports:
      - "8080:80"
    depends_on:
      db:
        condition: service_healthy
    labels:
      - "traefik.http.routers.api.rule=PathPrefix(\`/api\`)"
  web:
    image: nginx
    ports:
      - "3000:80"
    depends_on:
      - api
      - db
volumes:
  data: {}
`;

describe("composeServices", () => {
  it("tira os serviços, as imagens, o build, as portas, as rotas, as dependências e o healthcheck", async () => {
    const w = await bootApp();
    store().workspaceStore.files[store().workspaceStore.root + "docker-compose.yml"] = { content: COMPOSE, orig: null };
    const { composeServices } = await import("../src/features/stack");
    expect(composeServices()).toEqual([
      { name: "db", deps: [], image: "postgres:16", hc: true },
      { name: "api", deps: ["db"], build: "api", port: "8080", route: "/api" },
      { name: "web", deps: ["api", "db"], image: "nginx", port: "3000" },
    ]);
  });

  it("sem docker-compose.yml não há serviços", async () => {
    const w = await bootApp();
    delete store().workspaceStore.files[store().workspaceStore.root + "docker-compose.yml"];
    const { composeServices } = await import("../src/features/stack");
    expect(composeServices()).toBe(null);
  });
});
