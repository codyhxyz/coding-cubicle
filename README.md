# Coding Cubicle

A first-person office where every coding agent you run in [herdr](https://herdr.dev) has a desk.

![Walking out of the elevator to a cat holding up a letter, answering its question, and opening the map](docs/demo.gif)

Raised hands are questions. Click someone to talk to them, and what you type goes to that agent.

## Try it

```bash
git clone https://github.com/codyhxyz/coding-cubicle.git
cd coding-cubicle
bun install
bun demo         # an invented office, http://localhost:4748
bun start        # your own agents, http://localhost:4747
```

You need [Bun](https://bun.sh). For your own agents you also need herdr running, and [Claude Code](https://claude.com/claude-code) signed in, which writes the goals.

## Getting around

| Do this | To |
|---|---|
| `W` `A` `S` `D` and the mouse | Walk and look. Hold `Shift` to run. |
| Click someone | Go to them and talk |
| `N` | Go to whoever has waited longest |
| Hold `V` | Talk out loud to the nearest agent within 5 metres. It's sent when you let go. |
| `,` | Settings, where you can change the hearing range |
| `M` | Open the map |
| `Esc` | Walk away, or get your mouse back |

To talk with `V`, run `brew install whisper-cpp` and `bun run voice` once. The second one downloads a 574 MB speech model.

## Who's doing what

| At a desk | Means |
|---|---|
| Hand up with a letter, red monitor | Asking you something |
| Stop sign, magenta monitor | Needs your approval |
| Parcel by the chair, blue monitor | Finished, and you haven't looked yet |
| Hammer, book, spyglass, megaphone, thought bubbles | Editing or running, reading, browsing, delegating, thinking |
| Chicks | Subagents at work |
| Asleep | Nothing needed |
| Lost in grey cloud | herdr can't tell |

Every herdr workspace has its own patch of carpet, and nobody ever changes desks. [How it works](docs/how-it-works.md).

## Limits

- Goals and questions are read from Claude Code and Pi sessions. Other agents show only what herdr knows about them.
- "Open in herdr" opens Ghostty, on a Mac.

## Privacy

The server listens on your machine only. To write each goal, it sends the end of that agent's conversation to Anthropic through your own Claude Code. `bun demo` sends nothing. The microphone is on only while you hold `V`, and your speech is turned into text on your machine.

## License

[AGPL-3.0](LICENSE). Not affiliated with herdr or Anthropic.
