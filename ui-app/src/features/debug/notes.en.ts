/* As notas em inglês: a língua por omissão da documentação. O par de `notes.ts`: muda os dois no mesmo commit. */
import type { FeatureText } from "../../app/notes/types";

export const DEBUG_NOTES_EN: FeatureText = {
  id: "debug",
  title: "Run and Debug: see and change values with the program stopped",
  summary:
    "With the program stopped, you see what each name is worth without leaving the code, change a value to test a hypothesis and restart with the code you just wrote.",
  updated: "2026-12-23",
  actions: [
    {
      key: "f5:python-go",
      title: "Debug a program or a test in Python or Go",
      where: ["editor › F5", "Run and Debug › debug a test"],
      what: "Breakpoints, stepping, the call stack and variables work in Python and Go as in Rust, and Co-Dev drives the same session with /debug.",
      howTo: [
        "Open the project folder and set a breakpoint.",
        "Press F5 and pick the program, or pick a test by name.",
        "For Co-Dev to find and fix the problem, type /debug with the name of the failing test.",
      ],
      flow: [
        "Python uses the project's debugpy (.venv or venv) or dxtutor's; Go uses dlv.",
        "An exception nobody catches, a failing test or a panic stops the program on that line; the box in the panel turns this off.",
      ],
      tips: ["If the debugger is missing, dxtutor shows the command that installs it: copy it into the terminal."],
      limits: [
        "dxtutor does not install debugpy or dlv.",
        "A Django project runs with RUN, not with F5.",
        "In Python, hovering does not show a property: reading it would run your program's code.",
      ],
    },
    {
      key: "hover:value",
      title: "See the value on hover",
      where: ["editor › mouse resting on a name, with the program stopped in that file"],
      what: "Shows the type and value of the variable or field under the mouse, with the first fields if it is a structure.",
      howTo: [
        "Set a breakpoint, press F5 and wait for the stop.",
        "Rest the mouse for half a second on a name, e.g. `total`, or on a field, e.g. `head` in `self.order.head`.",
      ],
      flow: [
        "The value is read in the frame selected in the call stack and appears first; the language server information is added underneath when it arrives.",
        "Only names and fields are evaluated: a call, a macro or text show no value, because hovering must not run your program's code.",
      ],
      tips: ["Pick another frame in the call stack to see the values of the caller."],
      limits: ["It needs a DAP session (lldb-dap); with gdb there are only the values in the panel.", "Only in the file of the selected frame, and while the program is stopped."],
    },
    {
      key: "dbg-set",
      title: "Change the value of a variable",
      where: ["Run and Debug › Variables › “✎” on the variable's line, or double-click it"],
      what: "Changes the value in the memory of the stopped program, so you can try what happens without recompiling.",
      howTo: ["With the program stopped, click “✎” on the variable's line.", "Type the value and press Enter; Esc leaves it as it was.", "Continue or take a step: the program goes on with the new value."],
      flow: ["The debugger receives the value (`setVariable`), and the panel, the watches and the values in the editor are read again. A value the debugger refuses changes nothing, and a notice says why."],
      limits: ["Simple values only (numbers, booleans, characters): a structure is changed field by field.", "The file does not change: on the next start the value is again the one in the code.", "In a recording (rr) nothing can be changed: it has already happened."],
    },
    {
      key: "tb:restart",
      title: "Restart with the current code",
      where: ["debugger toolbar › Restart", "shortcut › Ctrl+Shift+F5"],
      what: "Stops the session, builds the same program or test again and launches it with the same arguments and breakpoints.",
      howTo: ["Fix the code during the stop.", "Click “Restart”."],
      flow: ["If the code does not compile, the old program is not launched: the panel shows the error.", "A test is picked again by name; if it no longer exists, the panel says so."],
      limits: ["An executable you gave by hand is launched as it is: dxtutor does not know how to build it.", "In a recording (rr), it goes back to the start of the recording."],
    },
  ],
};
