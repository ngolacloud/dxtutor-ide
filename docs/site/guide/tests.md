# Tests

The **Testing** view, in the activity bar, finds the project's tests and runs them with the project's own tool. It recognizes cargo, go, pytest, unittest, vitest, jest and Playwright, among others.

![The project's tests in the IDE](/img/en/testes.png)

## Run

Press run in the view, or use **Tests: Run All (live)** in the command palette. The **Tests** tab of the panel shows each test as it arrives. A click on a failure opens the line where it happened.

The **Tests in the code** list shows the Rust, Go and Python tests, one by one. In other languages, such as JavaScript, it runs the suite with the project's command (for example, `npm test`).

In a Python project, the tests run with the folder's virtual environment (`.venv` or `venv`). Without one, they run with `python3`.

**Watch** runs the tests again when a file changes.

## Coverage, tags and performance

- The layers button, on a runner, measures **coverage**.
- A project with tags lets you run **a single tag**.
- A runner with **benchmarks** runs them with the pulse button.
- In **Playwright**, the IDE shows the screenshots and logs the tests left behind.

## When a test fails

Ask Co-Dev to fix it, or use [`/debug`](./debug#ask-co-dev-for-help) to find the cause in the debugger.

Details in [Testing](/reference/actions/testing).
