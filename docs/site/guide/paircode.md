# Pair program with PairCode

PairCode connects two dxtutor IDE instances to the same project. Whoever opens the session is the **host**: the code, git and the terminal are those on their machine.

## Open a session

1. Open the project and choose **Pair › PairCode: Host a Session…** (<kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>P</kbd>).
2. Copy the token, which starts with `dxp_`, and send it to the other person over a secure channel.
3. On the other side, they choose **Pair › PairCode: Join with a Token…** and paste it.

::: warning The token is a password
Anyone who has it can get into your project and, when driving, uses your terminal. Share it only with people you trust and end the session when you finish.
:::

## Who does what

| Role | What they can do |
|---|---|
| **The driver** | Types in the editor and in the shared terminal |
| **The navigator** | Follows the driver's file, position and cursor, read-only |

- The navigator asks for control with **PairCode: Request Control**; the driver accepts or refuses.
- The driver can also hand it over with **PairCode: Give Control**.
- The host can always take it back.

The guest's edits are saved to the host's disk. The folder the guest had open comes back when they leave.

## Video call

It opens when you connect, in a small window you can drag, with buttons for the microphone, the camera, control and leaving. On macOS, the system asks for permission the first time.

On most Linux distributions, the call goes through PairCode's own channel and the window shows **relay**: it uses more network and has lower quality.

## The network

The two machines must be able to see each other: on the same network, or on a VPN such as Tailscale or WireGuard. Over the internet without a VPN, the host opens TCP port 47821 on the router and the guest fills in the **via** field with `address:port`. There is no public relay server.

The traffic is encrypted with a key created for the session, which travels in the token. Only one guest can join at a time.
