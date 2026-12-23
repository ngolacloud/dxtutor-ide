/* ═════════ dxtutor IDE — os comandos de um projecto (ADR-0006, R2d) ═════════
   Regra PURA: dado o tipo de um projecto detectado (`detect_projects`) e os ficheiros que tem,
   os comandos habituais do ecossistema para o correr, compilar e testar — os do Node vêm dos
   `scripts` reais do package.json, com o gestor de pacotes do lockfile. Sem DOM nem `window`:
   recebe o mundo por argumento. Um tipo sem comandos conhecidos devolve lista vazia (a vista
   di-lo em vez de inventar). */
import { fixedCopy } from "../app/i18n-copy";
import { RUN_MESSAGES, type RunKey } from "./run.messages";

const ptLabel = fixedCopy(RUN_MESSAGES.ptAO);


export interface ProjectCommand {
  cmd: string;
  label: string;
}

/** O que a regra precisa de saber sobre a pasta do projecto. */
export interface ProjectFiles {
  /** O ficheiro (relativo à pasta do projecto) existe? */
  has(file: string): boolean;
  /** O conteúdo de um ficheiro de texto (relativo), ou null. */
  read(file: string): string | null;
}

/** O gestor de pacotes do Node pelo lockfile (npm por omissão). */
export function nodePm(f: ProjectFiles): string {
  if (f.has("pnpm-lock.yaml")) return "pnpm";
  if (f.has("yarn.lock")) return "yarn";
  if (f.has("bun.lockb") || f.has("bun.lock")) return "bun";
  return "npm";
}

/** `label`: os rótulos na língua da interface (o pane passa o seu tradutor); sem ele, os de antes (português). */
export function commandsFor(kind: string, f: ProjectFiles, label: (k: RunKey) => string = ptLabel): ProjectCommand[] {
  switch (kind) {
    case "rust":
      return [{ cmd: "cargo run", label: label("run") }, { cmd: "cargo build", label: label("build") }, { cmd: "cargo test", label: label("tests") }];
    case "go":
      return [{ cmd: "go run .", label: label("run") }, { cmd: "go build ./...", label: label("build") }, { cmd: "go test ./...", label: label("tests") }];
    case "node": {
      const pm = nodePm(f);
      let scripts: Record<string, unknown> = {};
      try { scripts = (JSON.parse(f.read("package.json") || "{}").scripts || {}) as Record<string, unknown>; } catch { scripts = {}; }
      const names = Object.keys(scripts).filter((k) => typeof scripts[k] === "string");
      if (!names.length) return [{ cmd: `${pm} install`, label: label("installNoScripts") }];
      return names.map((k) => ({ cmd: `${pm} run ${k}`, label: String(scripts[k]) }));
    }
    case "python": {
      const out: ProjectCommand[] = [];
      if (f.has("manage.py")) out.push({ cmd: "python3 manage.py runserver", label: "Servidor Django" });
      if (f.has("main.py")) out.push({ cmd: "python3 main.py", label: label("runMain") });
      out.push({ cmd: "python3 -m pytest", label: `${label("tests")} (pytest)` }, { cmd: "python3 -m unittest discover -v", label: `${label("tests")} (unittest)` });
      return out;
    }
    case "java":
      if (f.has("pom.xml")) return [{ cmd: "mvn -q package", label: label("build") }, { cmd: "mvn -q test", label: label("tests") }];
      return f.has("gradlew")
        ? [{ cmd: "./gradlew build", label: label("build") }, { cmd: "./gradlew test", label: label("tests") }]
        : [{ cmd: "gradle build", label: label("build") }, { cmd: "gradle test", label: label("tests") }];
    case "php":
      return [{ cmd: "composer install", label: label("install") }];
    case "ruby":
      return f.has("Rakefile")
        ? [{ cmd: "bundle install", label: label("install") }, { cmd: "bundle exec rake", label: "Rake" }]
        : [{ cmd: "bundle install", label: label("install") }];
    default:
      return [];
  }
}
