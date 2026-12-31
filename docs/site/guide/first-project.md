<script setup>
import { withBase } from 'vitepress'
</script>

# The first project, with a single request

Describe what you want and Co-Dev creates the folder, writes the files and runs the tests. You read and accept. This video shows the whole journey.

<video controls preload="metadata" poster="/img/en/interface.png" style="width:100%;aspect-ratio:16/10">
  <source src="/video/primeiro-projecto.mp4" type="video/mp4">
  <track kind="captions" :src="withBase('/video/first-project.en.vtt')" srclang="en" label="English" default>
</video>

*Recorded in the app with a local model ([qwen3.5:9b tuned for code](/guide/models#better-code-from-a-small-model), in Ollama), with no account and no cost. The waits are sped up: in reality, Co-Dev took ten minutes. The video shows the Portuguese interface, with English captions; the steps and the buttons are the same in English.*

## Before you start

- [Install dxtutor](/guide/install) and [connect a model](/guide/models). A local model or your account will do.
- For this example you need [Node.js](https://nodejs.org/), which runs the tests, and Python 3, which serves the page.

## 1. Write the request

With no folder open, type in the Co-Dev box:

```text
Create a web app to split a restaurant bill, with no dependencies and with short code.
The person types the total, the tip percentage and the number of people and sees right away, on every keystroke, how much each one pays, in kwanzas (Kz). If a value is missing or invalid, they see "Fill in all three fields".
All the files are in the root:
- conta.mjs exports the pure function dividir(total, gorjeta, pessoas), which returns a number, or null if any value is invalid;
- index.html and estilo.css draw a simple, good-looking card;
- app.mjs, loaded with <script type="module">, imports dividir from ./conta.mjs, reads the fields with addEventListener('input') and shows the result;
- conta.test.mjs tests the function with node:test and node:assert;
- package.json with "test": "node --test" and "start": "python3 -m http.server 3000".
At the end run npm test.
The requirement has exactly this form, with no other headings:
## RF-1 — Split the bill
Criteria:
- Given…, when…, then…
```

Press <kbd>Enter</kbd>. Co-Dev creates a folder for the project and opens it. The first time, the system asks you for permission for the projects folder.

::: tip A request that gets good results
Say what the person does with the app, what each file contains, how it is tested and how it starts. The smaller the model, the more this matters. End with "at the end run the tests", so the result is verified.
:::

## 2. Approve the requirement

Before the code, Co-Dev writes what it understood in `docs/spec/requirements.md`, with criteria that can be verified. Read them: this is where a misunderstanding is cheapest to fix. Accept the file and, when it asks, click **Allow** to link the work to that requirement.

## 3. Accept the files

Each file is written in front of you, in the editor. Click **Accept all** in the conversation, or decide hunk by hunk.

![Co-Dev writing a file, with the buttons to accept or reject](/img/en/rever-blocos.png)

In a newly created project this also happens in Auto mode, because there are no tests yet to confirm the result. See [Review changes](/guide/review-changes).

## 4. Run the tests and the app

Co-Dev runs the tests at the end of the request. In the video one of them fails, because of rounding; it reads the error, fixes it and runs again until it passes. To see the app:

1. Open the terminal and type `npm start`.
2. In the command palette, choose **Preview: Open Localhost…** and port 3000.

![The finished app, running inside dxtutor](/img/en/preview.png)

## 5. Continue the conversation

Ask for the next change in the same conversation, for example "round the amount up to the whole kwanza". If you do not like the result, `/reverter` puts the files back as they were before the request.

## If the result is not what you expected

| What you see | What to do |
|---|---|
| Co-Dev repeats the requirement without moving on | The format of the criteria failed. Ask it for a list with "- Given…, when…, then…" under "Criteria:", as in the example |
| A test fails | Ask "fix the failing test and run it again". The test output is already in the conversation |
| It takes a long time | A local model depends on your machine. Use a smaller one or an account |

## Next

- [Work with Co-Dev](/guide/co-dev): the modes and the commands.
- [Plan a product](/guide/plan): from requirement to issues, for something bigger.
- [Git](/guide/git): save the work and open a pull request.
