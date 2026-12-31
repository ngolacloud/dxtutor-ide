# Edit code

## Open a folder

**File › Open Folder** (<kbd>Ctrl</kbd> <kbd>O</kbd>) opens a project. The first time, the system asks whether dxtutor may work in that folder; only the folders you authorize are accessible. You can also clone a repository or create a project from the welcome page.

The IDE saves on its own as you type. What git ignores (`node_modules`, `target`…) is not loaded.

## Start from a template

**New Project…** creates a complete project, with tests, a Dockerfile and CI, in Rust, Go, Node.js, FastAPI, Django, NestJS, Next.js, Laravel and others.

![The New Project dialog, with one card per template](/img/en/novo-projecto.png)

The **Ready to deploy** cards also bring the path to production. See [New project](/reference/actions/newproject).

## Write

The editor closes brackets and quotes, indents on <kbd>Enter</kbd> and completes as you type.

| Action | Shortcut |
|---|---|
| Open a file by name | <kbd>Ctrl</kbd> <kbd>P</kbd> |
| Go to a line | <kbd>Ctrl</kbd> <kbd>G</kbd> |
| Ask for suggestions | <kbd>Ctrl</kbd> <kbd>Space</kbd> |
| Comment the line | <kbd>Ctrl</kbd> <kbd>/</kbd> |
| Comment a block | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>A</kbd> |
| Format the document | <kbd>Shift</kbd> <kbd>Alt</kbd> <kbd>F</kbd> |
| Go to the next problem | <kbd>F8</kbd> |
| Send the selection to Co-Dev | <kbd>Ctrl</kbd> <kbd>I</kbd> |

## Search the project

<kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd> searches all files and lets you replace.

## A folder in the explorer

Right-click a folder to open the project flow from it: ask Co-Dev, run the tests, lint or the project, and open a terminal there.
