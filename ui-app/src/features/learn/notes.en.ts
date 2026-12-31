/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const LEARN_NOTES_EN: FeatureText = {
  id: "learn",
  title: "Learning Track",
  summary:
    "Guided tracks to learn a language, a framework or a tool: read the concept, write the program line by line and apply it in a challenge graded by hidden tests. Courses arrive as plugins (`ngolacloud/dxtutor-course-<id>`).",
  updated: "2026-12-07",
  actions: [
    {
      key: "lt-pick",
      title: 'Choosing what to learn: languages and "Frameworks & tools"',
      where: ['Learning Track › "Choose what to learn"', "the picker that opens when there is no track"],
      what: 'Shows the 10 official languages and, in a separate section, the official frameworks and tools (Dxjs, Seiva, Django, Delonix Engine, Docker, Podman, Kubernetes, Odoo). A card with an installed course says "Available" and opens the level choice; an official one not yet installed says "Install" and installs the official plugin (`ngolacloud/dxtutor-course-<id>`) in one click.',
      howTo: [
        'Open the Learning Track and click "Choose what to learn".',
        'Choose a language, or a card from the "Frameworks & tools" section.',
        'Choose the levels (Basic, Intermediate, Advanced) and click "Start".',
      ],
      flow: [
        "On the desktop, the catalog asks the backend for the installed plugins (`plugin_list`) and the courses (`list_courses`, with each one's category and `subject`).",
        "A language course is loaded with `get_course(language)`; a framework/tool one with `get_course(language, subject)`, and the track is keyed by the `subject` (for example `django`).",
        "The course language (for example `python` in a Django course) is the one that writes and grades the exercises: it gives the file extension, the indentation and the evaluator.",
        '"Install" calls `plugin_install` with the card\'s id (the backend downloads the official repository); at the end the catalog reloads and the card becomes "Available".',
        'The IDE ships no courses: all of them are installed plugins (ADR-0008). Official cards without a course have no progress or demo content; frameworks from community plugins that have a course come at the end, as "Community".',
      ],
      tips: [
        'A framework or tool installs like a language: in "Course plugins", type the id (`django`) for the official plugin, or `owner/repo` for another.',
        'On the first step, "About" shows the official documentation and what to install to practice.',
        'The picker closes with the button in the corner, with Esc or with a click outside the box; it opens again from "Choose what to learn".',
      ],
      limits: [
        'There are no courses in the browser: the cards are disabled, "In the desktop app".',
        'Installing needs network access (GitHub); after that, the course is prepared once (see "Preparing a course").',
      ],
    },
    {
      key: "lt-file",
      title: "Project step: several files",
      where: ["Learning Track › a challenge with the file list above the editor"],
      what: 'A challenge can be a small project: several files (one opened first, some read-only) and hidden tests that run on the whole project. "Submit" sends every file you can edit.',
      howTo: [
        "Open the challenge: the main file opens in the editor.",
        'Click the name of another file in the list above the editor to open it; those marked "read-only" can be read but not changed.',
        'Write the solution in as many files as you need and click "Submit".',
      ],
      flow: [
        "Each file of the step enters the Learning Track workspace with its starting content, only once (what you wrote stays).",
        '"Submit" calls `submit_step` with `files`: the editable files with their current content. The read-only ones are never sent.',
        "The backend builds the tree (`ProjectFiles::learner_tree`): it refuses a read-only or unknown file, restores missing ones as at the start and always uses the course copy for the read-only ones.",
        "The evaluator writes the tree and the hidden tests to a new folder (paths checked, no `..`) and runs the project command of the language's evaluator (`project_test_cmd`). Exit code 0 = passed.",
        "When you pass, the reference solution arrives as files, with the explanation; before that, neither the tests nor the solution leave the backend.",
      ],
      tips: [
        "The hidden tests run over all the files: one unfinished module fails the step, even if the main one is right.",
      ],
      limits: [
        "Desktop app only.",
        "Today the evaluators for Python (`unittest`; in a project with `manage.py` at the root, Django's `manage.py test`), TypeScript (`node --test`) and Rust (`cargo test`, a crate or a workspace) run project steps; the other languages say they do not support it yet.",
        "No new files are created: the step brings all the files you work with.",
      ],
    },
    {
      key: "lt-pick",
      title: "The Dxjs course: from the first signal to a small app",
      where: ['Learning Track › "Choose what to learn" › "Frameworks & tools" › Dxjs'],
      what: "The official course for dxjs, NgolaCloud's reactive UI engine: 12 units, from signals, computeds and effects to `@dxjs/query`, `@dxjs/forms`, `html` templates, components and a tasks app. The exercises are written in TypeScript and run against the real dxjs 1.3.0.",
      howTo: [
        'Choose the Dxjs card in the "Frameworks & tools" section and the levels you want.',
        "Open each unit's lesson (in English or Portuguese), run and change the programs, and solve the three challenges; four of them are multi-file projects.",
        'Write `import { signal } from "@dxjs/core"` as in a real project: the course ships the library.',
      ],
      flow: [
        "The course is the official plugin `ngolacloud/dxtutor-course-dxjs`, in the `framework` category, graded in its container by the TypeScript descriptor (Node with type stripping).",
        "dxjs is not on npm: the course declares support files (`[support]`), read-only (the `cdn/dxjs.js` bundle of version 1.3.0, one module per `@dxjs/*` package and a DOM for Node (happy-dom)), which the evaluator writes next to the files of each step. Grading runs without network.",
        "A support file never replaces a step file, or the other way around; support files never go to the UI.",
      ],
      tips: [
        "The course container brings Node.js and dxjs: your machine only needs a container runtime (Podman, Docker or Delonix).",
        'On the first step, "About" takes you to the official documentation at ngolacloud.github.io/dxjs.',
        "In a keyed list (`list`), each row is drawn once per key and its reactive bindings stay alive while the row exists: unit 11 teaches you to key by `id` and to bind what changes in the row (fixed in dxjs 1.3.0; in 1.2.0 those bindings stopped at the first change of the list).",
      ],
      limits: ["Desktop app only; in the browser the card is disabled."],
    },
    {
      key: "lt-pick",
      title: "The Django course: from a view to a small reading app",
      where: ['Learning Track › "Choose what to learn" › "Frameworks & tools" › Django'],
      what: "The official course for Django 5.2 LTS: 9 units (views and URLs, models and migrations, the ORM, templates, forms, the admin, testing and a JSON API with Django only) that build a small reading app (books, authors and reviews). The exercises run against the real Django, with Django's own test runner.",
      howTo: [
        'Choose the Django card in the "Frameworks & tools" section and the levels you want.',
        'The first time, prepare the course (card "Prepare this course"): it builds the course container, with Python and Django.',
        "Read each unit's concepts, write the drills line by line and solve the projects: each one is a Django project with `manage.py`, where only the task's files are editable.",
      ],
      flow: [
        "The course is the official plugin `ngolacloud/dxtutor-course-django`, in the `framework` category, graded in its container by the Python descriptor.",
        "Django and its dependencies are installed in the course image, at exact versions; grading runs in that image, without network and with SQLite only.",
        "In a project step, the descriptor sees `manage.py` at the root and runs `manage.py test`: the test database is created in memory, the migrations run and the hidden tests decide; a test that does not run never counts as passed.",
      ],
      tips: [
        "Your own Python is neither used nor touched: the course container brings its own.",
        'On the first step, "About" takes you to the official Django 5.2 documentation at docs.djangoproject.com/en/5.2.',
      ],
      limits: [
        "Desktop app only; in the browser the card is disabled.",
        "No new files are created: a migration to write already comes in the step, empty.",
      ],
    },
    {
      key: "lt-pick",
      title: "The Kubernetes and Delonix courses: manifests graded without a cluster",
      where: ['Learning Track › "Choose what to learn" › "Frameworks & tools" › Kubernetes or Delonix Engine'],
      what: "Two tool courses where you write YAML: Kubernetes (18 units, of which the first 11, from objects and Pods to Kustomize, need no cluster) and Delonix Engine 0.2.1 (9 units, from manifests and Pods to compose files and a whole project in a Stack). Each challenge is graded on your machine, without a cluster and without touching the container engine.",
      howTo: [
        'Choose the Kubernetes or Delonix Engine card in the "Frameworks & tools" section and the levels you want.',
        'Open the unit\'s lesson: change the files and click "Run" to see what the tool reads or rejects. Then solve the challenges: each one is a small project of YAML files.',
        'Click "Submit": the result lists each check, ✓ or ✗, with what was expected and what was found.',
      ],
      flow: [
        "The courses are the official plugins `ngolacloud/dxtutor-course-kubernetes` and `-delonix`, in the `tool` category; they are written and graded in `yaml`, in the course container (which brings kubectl and delonix).",
        "Each challenge brings, in the hidden files, a `checks.toml`: checks on the YAML (a path and an assertion: equals, matches, only these keys, a selector that picks another document's labels, a name that exists in another file) and, sometimes, a command of a tool.",
        "The commands can only be the ones in the backend's list (`tutor_core::toolcheck`): `kubectl kustomize <folder>`, `delonix manifest render -f <file>` and `delonix compose config -f <file> -p <project>`. None of them goes to the network, a cluster or the container engine.",
        "They run without a shell, with a clean environment, an empty `HOME` and `KUBECONFIG` in a temporary folder (your kubectl contexts are never read) and a time limit. A kustomization that points to the network or uses Helm, or a compose port without the host port, is refused before it runs.",
      ],
      tips: [
        "kubectl and delonix 0.2.1 come in the course container: your machine only needs a container runtime to build it.",
        "The grading report shows the output of the command that failed: it is the same message you would see in the terminal.",
      ],
      limits: [
        "Desktop app only; in the browser the cards are disabled.",
        'Kubernetes units 1 to 11 are offline; units 12 to 18 run the manifests on the course\'s practice cluster (see "The Kubernetes practice cluster").',
        "`delonix manifest validate` is not used in grading: it reads the engine's state (and touches the host's cgroups); references between documents are checked by the course, from your files.",
      ],
    },
    {
      key: "lt-prepare",
      title: "Preparing a course: building its container once",
      where: ['Learning Track › a step of an installed course › card "Prepare this course"'],
      what: "Each course is graded in its own container: an image with the course's tools and the evaluator (`dxtutor-grade`), built once from the course's devcontainer with your container runtime. After that, each step runs in that image, without network.",
      howTo: [
        'Open a course step: while the container is not built, the "Prepare this course" card appears.',
        'Click "Prepare course" and read, in the dialog, the base images (each pinned by its sha256 digest) and the exact command.',
        'Approve: the build takes from one to several minutes, depending on the course; at the end the card disappears and "Submit" grades.',
      ],
      flow: [
        "The backend builds the plan (`course_prepare_status`): the build of the devcontainer image with your machine's runtime (`podman build` or `docker build`, tag `localhost/dxtutor-course-<course>:<version>-<hash>`) and the list of base images.",
        "The shared approval dialog shows the images and the command. A refusal goes to the audit log and nothing runs.",
        "Once approved, `course_prepare` only runs if the approved command is the current plan; it records the operation in the audit log before running and again with the result.",
        'From then on each "Submit" runs that image\'s `dxtutor-grade` (`run --rm -i --network none --read-only`, with no capabilities, with limits), with the course mounted read-only and the student\'s work sent in the request; nothing from the student\'s folder is mounted.',
        "Without the image (or with an updated course, which is a different image), grading refuses with `COURSE_NOT_PREPARED` and the card appears again.",
        'An installed course without `.devcontainer/` (from before ADR-0008) is not graded: the step says `COURSE_NEEDS_UPDATE` and offers "Update the course", which installs it again from its source.',
      ],
      tips: [
        "On the command line, `dxt plugin prepare courses/<id>` builds the same image and `dxt plugin test courses/<id>` proves each step in it.",
        "The image shows up among your images as `localhost/dxtutor-course-…`; deleting it only forces you to prepare again.",
        "A third-party course can declare whatever base images it wants: check the list in the dialog before approving.",
      ],
      limits: [
        "Desktop app only, with a container runtime (Podman, Docker or Delonix).",
        "Needs network access during preparation (the base images and what the devcontainer installs).",
      ],
    },
    {
      key: "lt-cluster-start",
      title: "The Kubernetes practice cluster: start, delete and grade live",
      where: [
        'Learning Track › Kubernetes › a step in units 12 to 18 › cards "Prepare this course" and "Practice cluster"',
      ],
      what: "The last seven units of the Kubernetes course apply your manifests on a real Kubernetes (a single-node cluster, Kubernetes v1.36.4, that dxtutor creates on your machine with Delonix: `delonix cluster create`, kind mode) and check what Kubernetes did: a rollout, ready Pods, a completed Job, a Service with endpoints, a container killed for exceeding the memory limit.",
      howTo: [
        'Prepare the course once ("Prepare course"): the dialog shows the course image, the node image and the three images the units use, each checked by digest (about 1 GB).',
        'Click "Submit" on a live step: the first time the cluster is created (about four minutes); after that it is reused and, if it was stopped, it starts again (one to three minutes until Kubernetes responds).',
        'The "Practice cluster" card says whether the cluster is running and at what time it stops if nobody uses it. "Start practice cluster" starts it before you submit; "Delete cluster" deletes it.',
      ],
      flow: [
        "The evaluator runs in the course container, which has no cluster: every `kubectl` of a live step goes to the IDE (`engineCall` with the namespace), which decides it again (`livecheck::cluster_call`) and runs it on the cluster with its own kubeconfig and context.",
        "Each grading creates a new namespace (`dxt-<step>-<random>`), applies your files with `kubectl apply`, waits for what the step asks (`rollout status`, `wait --for=condition`, or a query repeated until a value matches) and reads the result with `kubectl get -o json`; at the end it deletes the namespace.",
        "Before touching the cluster, the checks that do not need it run; if they fail, the live part does not even start.",
        "The IDE only runs the commands on the allowed list (`apply`, `get`, `rollout status|undo|history`, `wait`, `logs`) and only in the namespaces that the grading created: no `exec`, no `port-forward`, no writes outside the namespace.",
        "Before each `apply`, the IDE reads the manifest again and refuses what would leave the namespace or the cluster: types not on the list (Namespace, RBAC, CRDs…), `metadata.namespace`, `hostNetwork`, `hostPath`, `hostPort`, privileged containers, and images that are not the installed course's (`:latest` and `imagePullPolicy: Always` included).",
        "The cluster has its own Delonix storage (`DELONIX_ROOT`) and its own kubeconfig in dxtutor's data folder (`practice-cluster`): it downloads nothing during grading, and your `~/.kube/config`, your containers and your images are never read or changed.",
        "On a Mac, Delonix works inside a Linux machine: the cluster and its images stay there, in a separate folder (`~/.local/share/dxtutor-practice`), and the dialog shows the `delonix machine ssh` commands that the IDE runs.",
        '"Start practice cluster" and "Delete cluster" show the exact command in the shared dialog; `learn_cluster_start`/`learn_cluster_delete` only run that one, and record it in the audit log before and with the result. A refusal is also recorded.',
        'A cluster unused for 20 minutes stops (the state stays); only "Delete cluster" deletes it, and the prepared images stay.',
      ],
      tips: [
        "On the command line: `dxt plugin prepare courses/kubernetes` and `dxt plugin test courses/kubernetes` (creates the cluster if needed and proves each step).",
        'When you finish the course, "Delete cluster" frees the node\'s disk space (about 3 GB with the images).',
      ],
      limits: [
        "Desktop app only, with Delonix 0.2 or later and kubectl on your machine. Without them, the card says what is missing and the offline units are still graded.",
        "On a Mac, Delonix's Linux machine has to exist and be running (`delonix machine init` creates it, `delonix machine start` starts it): the IDE does not do it for you.",
      ],
    },
    {
      key: "lb-run",
      title: "Reading an interactive lesson: run, see the error, follow the memory",
      where: ["Learning Track › a course with lessons (Rust, the first Go units) › the first step of the unit"],
      what: "The lesson takes up the whole editor, in the IDE language (Angolan Portuguese or English): text with a table of contents and reading time, programs that you run and change right there, programs that do not compile with the real error and how to read it, the stack and the heap step by step, questions and tables.",
      howTo: [
        'Use the "In this lesson" table of contents to jump to a section.',
        'In a program, change the code and click "Run"; "Reset" goes back to the original. In one that fails, "See it fixed" shows a solution.',
        'In the memory view, "Next" and "Previous" move line by line.',
        '"Explain this" sends the program (and the error, if you ran it) to Co-Dev.',
        'At the end, "Continue" marks the lesson as read and opens the first challenge.',
      ],
      flow: [
        '"Run" calls `learn_run`, which only accepts steps with a lesson: the program runs in the course container.',
        "A reply that arrives after you changed the program is thrown away.",
        "The texts come in both languages and the UI shows the active one; the code is the same.",
      ],
      tips: ["Try to read the error before seeing the explanation: it only appears after you run the program."],
      limits: [
        "Desktop app only, with the course prepared; without a backend, it shows the course output, proven with the compiler when the course was checked.",
        "A course whose image has an evaluator older than 0.9.0 asks you to update it and prepare it again.",
      ],
    },
    {
      key: "lb-hint",
      title: "Challenges with hints and with things you cannot use",
      where: ["Learning Track › a challenge in a unit with a lesson"],
      what: "The challenge says what is asked (write, fix or complete), what the answer cannot use, and gives hints, one at a time.",
      howTo: [
        'Click "Show a hint" when you need one; the next one only appears if you ask for it.',
        "Submit as in a normal challenge.",
      ],
      flow: [
        "An answer that uses something forbidden (for example `.clone()`) is refused before it is compiled; comments do not count.",
      ],
      tips: [],
      limits: ["Desktop app only: grading runs in the course container."],
    },
    {
      key: "learn:ask",
      title: "Asking the Tutor",
      where: ['Learning Track › any step › "Ask the Tutor", at the bottom of the panel'],
      what: "The Tutor gives you a hint or a question about the open step, from what you have already written. The model in use in Co-Dev answers, from any provider. It only explains: it does not write in your editor, and the step's points do not change.",
      howTo: [
        'Click "Ask the Tutor".',
        "Read the answer in the Co-Dev conversation; if you want to know more, type the next question right there.",
      ],
      flow: [
        "The request carries the step's statement, your code (in a project, the step's files) and, if the last grading failed, what it said. The solution and the hidden tests are never sent: the page does not have them.",
        "The request goes through `codevAsk` with the `explain` intent, without tools; the question and the answer stay in the conversation.",
      ],
      tips: ['After a "Submit" that did not pass, ask right away: the Tutor reads what failed.'],
      limits: [
        "Needs a provider with a key, or Ollama; if the model does not respond, the card says why.",
        "A very large step is cut (12,000 characters of code, 4000 of the grading).",
      ],
    },
    {
      key: "lt-complete",
      title: "Completing the exercise with Co-Dev (no points)",
      where: [
        'Learning Track › an unpassed challenge › "✦ Complete with Co-Dev"',
        'the chat, with the exercise open: "complete the exercise", "write the code in the editor", "implement the function"',
      ],
      what: 'Co-Dev writes what is missing in the exercise editor, hunk by hunk (change block), for you to accept or reject; then you click "Submit" as usual. If the hidden tests pass with blocks from Co-Dev, you move on to the next step, but the step is worth 0 points. "Try it yourself" goes back to the starter code, and passing without help gives the points.',
      howTo: [
        'Open a challenge and click "✦ Complete with Co-Dev" (or ask in the chat: "complete the exercise", "write the code in the editor", "implement the function"; a question (why, explain, hint) goes to the tutor).',
        'The blocks appear in the editor: "Accept" or "Reject" each one.',
        'Click "Submit": if the tests pass, "Continue →" opens the next step.',
        'To earn the points, click "Try it yourself" and solve it without help.',
      ],
      flow: [
        "The page sends the backend (`learn_complete`) the step id, your code and the output of the last failed grading; the backend reads the step from the INSTALLED course and builds the request with the instructions, the hints, the starter code and the read-only files: never the hidden tests or the solution, which the page does not have either.",
        "The request goes to the cheap model of the Co-Dev provider (Haiku on Claude, a Flash on Gemini), with the model policy and the secret redaction of any call; an answer that uses what the exercise forbids is requested again, once.",
        "Each file that changes is proposed through the same Co-Dev hunk review (`proposeInEditor`); in a project, only the files you can edit.",
        'With any block accepted, the step is marked "with the Co-Dev\'s help" (`LTS.assisted`): the track points do not count it. "Try it yourself" restores the starter code; if the step had already passed, it stays open (`LTS.redo`) without the points until you pass again, and the following steps stay unlocked.',
      ],
      tips: [
        "Read what Co-Dev wrote before accepting: the card says what it did and why, and the model and the cost of the request.",
      ],
      limits: [
        "Desktop app only and with a Co-Dev model turned on (in Settings).",
        "In the chat, only a clear request to complete (not a question) takes this path, and only with the exercise on screen.",
      ],
    },
  ],
};
