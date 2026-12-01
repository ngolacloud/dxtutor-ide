// Learning Track — os cursos de ferramentas (Kubernetes, Delonix, Docker, Podman). Escrevem-se em YAML ou Dockerfile,
// avaliam-se no contentor do curso (ADR-0008), e aparecem como «Available» na secção «Frameworks & tools» quando instalados.
import { describe, test, expect } from "vitest";
import { EVALUATION_LANGUAGES, FRAMEWORK_CATALOG, LANGUAGE_CATALOG, MAX_OFFICIAL_LANGUAGES, findLanguage, findSubject, languageCards, subjectCards } from "../src/features/learn/domain/catalog";
import type { Course } from "../src/features/learn/domain/types";
import type { CourseGateway, CourseSummary } from "../src/features/learn/application/ports";
import { loadCatalog } from "../src/features/learn/application/catalog-service";

const toolCourse = (subject: string): Course => ({ id: `${subject}-basics`, language: "yaml", category: "tool", subject, title: subject, summary: `${subject} course`, overview: "", units: [] });

const gateway = (list: CourseSummary[]): CourseGateway => ({
  available: () => true,
  listPlugins: async () => [],
  install: async () => { throw new Error("not used"); },
  remove: async () => {},
  listCourses: async () => list,
  getCourse: async (language, subject) => {
    if (language !== "yaml" || !subject) throw new Error(`unexpected ${language}/${subject}`);
    return toolCourse(subject);
  },
  submitStep: async () => ({ passed: false, summary: "", raw: "", gabarito: null }),
});

describe("cursos de ferramentas", () => {
  test("o YAML é uma linguagem de avaliação, não uma linguagem do catálogo", () => {
    expect(EVALUATION_LANGUAGES.map(l => l.id)).toEqual(["yaml", "dockerfile", "odoo-module"]);
    expect(LANGUAGE_CATALOG.some(l => l.id === "yaml")).toBe(false);
    expect(LANGUAGE_CATALOG).toHaveLength(MAX_OFFICIAL_LANGUAGES);
    // O editor tira daqui a extensão e a indentação (2 espaços, a convenção dos manifestos).
    expect(findLanguage("yaml", [])).toMatchObject({ extension: "yaml", indent: "  " });
    // Nunca vira um cartão de linguagem, nem com um curso indexado por `yaml`.
    expect(languageCards({ yaml: toolCourse("yaml") }, []).some(c => c.language.id === "yaml")).toBe(false);
    // O curso de Odoo (Learn P3c) escreve-se em ficheiros de módulos: Python por omissão, 4 espaços.
    expect(findLanguage("odoo-module", [])).toMatchObject({ extension: "py", indent: "    " });
    expect(LANGUAGE_CATALOG.some(l => l.id === "odoo-module")).toBe(false);
  });

  test("Kubernetes e Delonix ficam «Available» quando o backend serve os cursos", async () => {
    const list: CourseSummary[] = [
      { id: "kubernetes-basics", language: "yaml", category: "tool", subject: "kubernetes" },
      { id: "delonix-basics", language: "yaml", category: "tool", subject: "delonix" },
    ];
    const st = await loadCatalog(gateway(list));
    expect(st.problems).toEqual([]);
    expect(Object.keys(st.courses).sort()).toEqual(["delonix", "kubernetes"]);
    const cards = subjectCards(st.courses, st.plugins, true);
    for (const id of ["kubernetes", "delonix"]) {
      expect(cards.find(c => c.subject.id === id)).toMatchObject({ state: "available", community: false, summary: `${id} course` });
    }
    // Os outros oficiais instalam-se (sem conteúdo inventado).
    expect(cards.find(c => c.subject.id === "docker")!.state).toBe("install");
  });

  test("o que instalar: um runtime de contentores; o contentor traz o kubectl e o delonix; nenhum cluster offline", () => {
    expect(findSubject("kubernetes", [])!.install).toMatch(/container runtime.*kubectl v1\.36.*No cluster for units 1–11.*Delonix 0\.2\+/);
    expect(findSubject("delonix", [])!.install).toMatch(/container runtime.*delonix 0\.2\.1.*never touch an engine/);
    expect(FRAMEWORK_CATALOG.filter(f => f.id === "kubernetes" || f.id === "delonix").every(f => f.category === "tool")).toBe(true);
  });
});

describe("cursos de contentores (Learn P3a)", () => {
  const containerCourse = (subject: string): Course => ({ ...toolCourse(subject), language: "dockerfile" });
  const gw: CourseGateway = {
    ...gateway([
      { id: "docker-basics", language: "dockerfile", category: "tool", subject: "docker" },
      { id: "podman-basics", language: "dockerfile", category: "tool", subject: "podman" },
    ]),
    getCourse: async (language, subject) => {
      if (language !== "dockerfile" || !subject) throw new Error(`unexpected ${language}/${subject}`);
      return containerCourse(subject);
    },
  };

  test("Docker e Podman escrevem-se em Dockerfile e ficam «Available»", async () => {
    expect(findLanguage("dockerfile", [])).toMatchObject({ extension: "dockerfile", indent: "    " });
    expect(LANGUAGE_CATALOG.some(l => l.id === "dockerfile")).toBe(false);
    const st = await loadCatalog(gw);
    expect(st.problems).toEqual([]);
    const cards = subjectCards(st.courses, st.plugins, true);
    for (const id of ["docker", "podman"]) expect(cards.find(c => c.subject.id === id)!.state).toBe("available");
  });

  test("o que instalar diz a verdade: o motor da máquina, contentores de prática com limites, nada do utilizador tocado", () => {
    expect(findSubject("docker", [])!.install).toMatch(/Docker or Podman.*without network.*practice containers.*removed after each check/);
    expect(findSubject("podman", [])!.install).toMatch(/Podman 4\.4.*your own images and containers are not touched/);
  });
});
