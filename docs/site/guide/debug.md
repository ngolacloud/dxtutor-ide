# Debug

The debugger stops the program at a line and shows the value of each variable. It works with Rust, Python and Go.

![The Run and Debug view](/img/en/depurar.png)

1. Set a breakpoint: <kbd>F9</kbd>, or a click in the line margin.
2. Press <kbd>F5</kbd> and choose the program or the test.
3. When it stops, hover over a name to see its value.

| Action | Shortcut |
|---|---|
| Start or continue | <kbd>F5</kbd> |
| Set or remove a breakpoint | <kbd>F9</kbd> |
| Step over | <kbd>F10</kbd> |
| Step into | <kbd>F11</kbd> |
| Step out | <kbd>Shift</kbd> <kbd>F11</kbd> |
| Run to cursor | <kbd>Ctrl</kbd> <kbd>F10</kbd> |
| Restart with the current code | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F5</kbd> |
| Stop | <kbd>Shift</kbd> <kbd>F5</kbd> |

## Change a value

In **Variables**, double-click a variable and type another value to try out a hypothesis without changing the code.

## Ask Co-Dev for help

`/debug` followed by the symptom, for example `/debug the cart total is wrong with 3 items`. Co-Dev reproduces the bug, proves the cause in the debugger and proposes the fix with a test.

If you already have the program stopped, **Co-Dev, investigate from here** continues from your session.

::: info What you need to install
Rust uses `lldb-dap`, Python uses `debugpy` and Go uses `dlv`. If one is missing, the IDE shows the command that installs it.
:::

Details in [Run and Debug](/reference/actions/debug).
