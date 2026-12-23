import { expect, it } from "vitest";
import { baseImage } from "../src/platform/desktop/base-image";

it("escolhe uma imagem de base, nunca a de um projecto da pessoa", () => {
  expect(baseImage("minha_app:dev\nrust:1-slim\nalpine:latest\n")).toBe("alpine:latest");
  expect(baseImage("alpine-da-casa:1\nregisto.local/alpine:3\nubuntu:<none>\npostgres:16")).toBe("");
  expect(baseImage("")).toBe("");
});
