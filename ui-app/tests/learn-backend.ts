// A fake desktop backend for the Learning Track tests. Since ADR-0008 F4 the IDE has no course of its own: every course is an
// installed plugin served by `list_courses`/`get_course`. The Rust course here is the backend's own DTO of two units of
// `courses/rust` (the fixture is generated and checked by `the_ui_learn_fixture_is_the_backends_course_dto`).
import fixture from "./fixtures/learn/rust-course.json";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Dto = any;

/** A deep copy of the Rust course as `get_course` gives it. */
export const rustCourse = (): Dto => JSON.parse(JSON.stringify(fixture));

/** The plugin entry of an installed course (`plugin_list`). */
export const plugin = (id: string, name: string, version = "2.0.0", extension = "rs") => ({
  entry: { id, name, version, source: `ngolacloud/dxtutor-course-${id}` },
  manifest: { language: { id, name, icon: "", extension, indent: "4" } },
  error: null,
});

/** The summary `list_courses` gives of a course. */
export const summary = (c: Dto) => ({ id: c.id, language: c.language, category: c.category, subject: c.subject, title: c.title, level: c.level, summary: c.summary });

/** A course whose container is built: nothing to prepare. */
export const READY = { needed: true, state: "ready", command: "", kind: "container", packages: [], dir: "/data/cc/rust", timeoutSecs: 300, fetchSecs: null, warmSecs: null, preparedAt: 1 };

export interface Backend {
  calls: Array<[string, Dto]>;
  /** Answers every other command; `undefined` fails the call as an unexpected one. */
  answer: (cmd: string, args: Dto) => unknown;
}

/** Installs `window.__TAURI__` serving `courses` (keyed by language) with `plugins` installed; a course's preparation is
 *  `READY` unless `answer` says otherwise. */
export function serve(w: Dto, courses: Dto[], plugins: Dto[]): Backend {
  const b: Backend = { calls: [], answer: () => undefined };
  w.__TAURI__ = {
    core: {
      invoke: async (cmd: string, args: Dto) => {
        b.calls.push([cmd, args]);
        if (cmd === "plugin_list") return plugins;
        if (cmd === "list_courses") return courses.map(summary);
        if (cmd === "get_course") {
          const c = courses.find((x) => (args.subject ? x.subject === args.subject : x.language === args.language && !x.subject));
          if (!c) throw new Error(`no course ${args.language}`);
          return c;
        }
        const r = b.answer(cmd, args) ?? (cmd === "course_prepare_status" ? READY : undefined);
        if (r === undefined) throw new Error("unexpected " + cmd);
        if (r instanceof Error) throw r;
        return r;
      },
    },
  };
  return b;
}
