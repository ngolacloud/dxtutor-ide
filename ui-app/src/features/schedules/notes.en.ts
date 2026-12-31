/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */

import type { FeatureText } from "../../app/notes/types";

export const SCHEDULES_NOTES_EN: FeatureText = {
  id: "schedules",
  title: "Scheduled agents: Co-Dev working on its own, on schedule",
  summary:
    "A scheduled agent is a headless Co-Dev run that the system starts on its own (every hour, every day or once a week) in a folder of yours: review yesterday's commits, look for vulnerabilities in dependencies, catch flaky tests. The panel shows each one, when it runs next, how the latest runs went, and lets you run now, pause, remove or add another.",
  updated: "2026-12-27",
  actions: [
    {
      key: "schedules:refresh",
      title: "See the scheduled agents",
      where: ["command palette › Agents: Scheduled Agents…"],
      what: "Opens the panel with each scheduled agent: the state (scheduled, running, paused, timer missing), when it runs, the folder, whether it can write, the next and last run, and the last runs with the result, the number of requests, the cost and what was refused.",
      howTo: [
        "In the command palette, choose \"Agents: Scheduled Agents…\".",
        "Open \"Last runs\" of an agent to read what it answered each time.",
        "The panel rereads by itself every 5 seconds while open; \"Refresh\" rereads now.",
      ],
      flow: [
        "The schedules are YOURS: they are kept in `schedules.json` in the app configuration, never in a project file: a repository never makes an agent run on its own.",
        "Each one is a system timer that calls this same binary (`dxtutor-ide agent schedule run <id>`): on Linux, a `systemd --user` one (`dxtutor-agent-<id>.timer`, with `Persistent=true`: a time missed with the computer off runs when it is turned on); on macOS, a `launchd` agent (`~/Library/LaunchAgents/dxtutor-agent-<id>.plist`).",
        "The state comes from systemd (`list-timers` and `list-units` in JSON) or from `launchctl list`; the saved runs (`<data>/schedules/<id>/`) are shown with the result already masked by the secret filter.",
        "\"Timer missing\" means the schedule exists but the system no longer has its timer: remove it and add it again.",
      ],
      tips: ["A scheduled agent goes to the folder's audit log like any Co-Dev session, and a system notification says how it ended."],
      limits: [
        "Needs the systemd user instance (Linux) or launchd (macOS). Without them, as on Windows, the panel says why and nothing is installed, paused or run.",
        "On macOS, a time that passed while the Mac was asleep runs when it wakes; with the Mac turned off, it is lost.",
        "On macOS, the system notifies you that dxtutor can run in the background (System Settings › General › Login Items). A folder in Documents, Desktop or Downloads may need your authorization on the first run.",
        "Each run spends the provider's model credit: prefer spaced-out schedules and short requests.",
      ],
    },
    {
      key: "schedules:add",
      title: "Add a scheduled agent",
      where: ["command palette › Agents: Scheduled Agents… › New scheduled agent"],
      what: "Schedules a request to Co-Dev for the open folder, from a template (\"Review yesterday's commits\", \"Dependency vulnerabilities\", \"Flaky and slow tests\", \"TODOs added this week\") or written by you.",
      howTo: [
        "Open the project folder and the panel.",
        "Choose a template (or write from scratch): the name, when (every hour, every day, or a day of the week, at a time), and what it should do.",
        "Leave \"Let it change files\" off, unless the agent really has to write.",
        "Click \"Add…\", check in the dialog the commands and the timer files, and approve.",
      ],
      flow: [
        "The backend plans first (`schedule_plan`): it validates the name, the `when`, the request and the folder, and returns the schedule with its id, the timer files and the commands (systemd's `enable --now`, launchd's `bootstrap`). The dialog shows them exactly as they are.",
        "Once approved, `schedule_add` installs exactly the approved plan (the same id), records it in the folder's audit log before and with the result, and undoes the installation if the system refuses.",
        "Read-only = plan mode: the agent reads and answers. Writing = auto mode: what the policy would ask a person is refused (nobody is at the keyboard), and the dialog asks for a reason.",
      ],
      tips: ["The templates are read-only and you can change the text before adding."],
      limits: ["The name takes letters, digits, `-` and `_` (up to 40) and is unique. The request has at most 8000 characters."],
    },
    {
      key: "schedules:run",
      title: "Run now, pause, resume or remove",
      where: ["command palette › Agents: Scheduled Agents… › the buttons of each agent"],
      what: "\"Run now\" does the same run the timer would, immediately. \"Pause\" stops the timer until you resume it. \"Remove\" deletes the schedule and its timer (the saved runs stay).",
      howTo: [
        "Click the agent's button; \"Run now\" and \"Remove\" show the command and ask for approval.",
        "A started run appears as \"running\"; the panel shows the result when it ends.",
      ],
      flow: [
        "Running = `systemctl --user start --no-block` of the schedule's service (`launchctl kickstart` on macOS): it runs outside the app (closing the app does not stop it) and under the same rules as the timer.",
        "Pause and resume = `disable --now`/`enable --now` of the timer (on macOS, `launchctl disable` and `bootout`, so the pause lasts after a restart); the pause is saved only if the system accepts it. They do not ask for approval: they return to a state you already approved.",
        "Each action goes to the audit log of the schedule's folder (`schedules`, `schedule.run`/`pause`/`resume`/`remove`) before and with the result; without audit it is not done.",
      ],
      limits: [
        "An agent that is already running is not run again until it finishes.",
        "On macOS, a running agent cannot be paused or removed until it finishes (stopping it there would cut the run halfway), and a paused agent has to be resumed to run.",
      ],
    },
  ],
};
