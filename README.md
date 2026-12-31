# Coding Cubicle

A first-person office where every coding agent you run in [herdr](https://herdr.dev/tui) has a desk.

![Walking out of the elevator to a cat holding up a letter, answering its question, and giving a penguin a thumbs up from the reaction wheel](docs/demo.gif)

Raised hands are questions. Click an agent to talk to it, and what you type goes straight there.

## Run it

Your agents have to run in [herdr](https://herdr.dev/tui), the terminal app, with its Claude Code integration. Without that, the office can't read what they're working on.

```bash
curl -fsSL https://herdr.dev/install.sh | sh
herdr integration install claude
```

Then get the office:

```bash
git clone https://github.com/codyhxyz/coding-cubicle.git
cd coding-cubicle
bun install
bun demo         # an invented office, http://localhost:4748
bun start        # your own agents, http://localhost:4747
```

With `bun start` running, open [codingcubicle.codyh.xyz](https://codingcubicle.codyh.xyz) and press "Open my office". That page shows the office on your own computer, and can't see into it. Or go to http://localhost:4747 yourself, which is also where the page takes you in Safari.

You need [Bun](https://bun.sh). For your own agents you also need herdr running, and [Claude Code](https://claude.com/claude-code) signed in, which writes the goals.

## Getting around

| Do this | To |
|---|---|
| `W` `A` `S` `D` and the mouse | Walk and look. Hold `Shift` to run. |
| `Space` | Jump, also onto chairs, desks, filing cabinets and the walls of a cubicle |
| `E` or click, pointing at an armchair | Sit down in it. `E` again gets you up, and so does walking off. |
| `E` or click, pointing at a button, a switch or a treat | Press it, or take it |
| Hold `C` or `Z` | Zoom in. Whoever you point at can be clicked and can hear you, however far away they are. |
| Point at an agent, or their bubble | See what they need from you, even if that's nothing. From outside their area you only see their goal, unless you zoom in. |
| `E` or click, pointing at an agent or their bubble | Go to them, see what they need from you and what that holds up, and start typing. `Enter` sends it. |
| `R` | Open the reaction wheel. Hold it, flick the mouse and let go, or tap it and click. |
| `Tab` | See everyone, whoever needs you on top, and go to any of them: `Tab` or the arrows to choose and `Enter` to go, a number, or a click. Works in a conversation too, and `Esc` takes you back to it. |
| `G` | Grab the furniture you're looking at, and put it down again. It goes where you go, and `Q` and `E` turn it. A mug or a keepsake goes where you look. |
| `E` or click, pointing at a workspace's sign or its goal board | Put all its furniture back where it was at first. `E` again undoes that. It only shows up once you've moved something. |
| Hold `V` | Talk out loud to the agent you're with or looking at, or else the nearest one within 5 metres. You see your voice while you talk, and it's sent when you let go. They think about it, say one sentence back in a speech bubble, and get to work. |
| Hold `Shift` + `V` | Talk to every agent within 5 metres, and the one you're looking at. You can add or let go of `Shift` while you talk. Whoever will get it lights up, and they each say something back. |
| `E` or click, pointing at a monitor with something to show you | Look at it up close. A page works like any other, and `Esc` or the X takes you back. |
| `E` or click, pointing at the podium's microphone | Talk to every agent in the office, with your voice echoing through it. `E` again sends it, and so does stepping down. Holding `V` anywhere on the podium does the same for as long as you hold it. They all look up, and each says one sentence back. |
| `1`, or the clipboard in the corner | Hold up your clipboard, or put it away. Its two bars are this Mac's CPU and memory, with each workspace's part in its own colour. While you hold it, CPU and memory hang under every workspace's sign and over every agent in the area you're in. Look at an agent to see its processes. |
| `E` at the radio | Next channel: Elevator, Bossa, On hold, Quiet, off. The radio is on your left as you come out of the elevator, and it plays all over the office. It fades as you take the elevator to another floor, which has sounds of its own. You can click it too. |
| `,`, or the gear in the top left | Settings, where you can change the hearing range and how long replies stay up |
| Look at the round map in the corner | See what's near you on the floor you're on: who sits where, how they're doing, where you are and which way you're facing. Whoever needs you from further away is on its rim. With your mouse free, click anyone or any area on it to go there. |
| `M` | Open the Fast-travel Map: the entire office, with a key on every workspace. Press it, or click, and you're there. The first nine have `1` to `9`, and after that come letters. A workspace keeps its key for as long as it's open. You can walk around with the map open: only `M`, `Esc`, its X or going somewhere on it closes it. |
| `H` | Hire a manager or an employee for the area you're in. Anywhere else, the assistant manager, who runs the entire office and reports to you, or a new branch. |
| `F` | Fire whoever you're with or looking at: `1` for yes, `2` for no. Looking at nobody, you get to pick. This ends their session at once. |
| `Esc` | Walk away, or get your mouse back |

With an agent, letters go into what you're writing. While you haven't written anything, hold `V` or `R` for a moment to talk or react.

Paste a picture into your line, or drop it anywhere on the page, and it goes along with whatever you type or say next. It can also go by itself. The office keeps it in `data/pasted` for a week, and Claude attaches it as if you'd pasted it in the terminal.

To talk with `V`, run `brew install whisper-cpp` and `bun run voice` once. The second one downloads a 574 MB speech model.

## Things to press

| Where | What it does |
|---|---|
| Next to the elevator | Opens its doors. Walk in and point at a floor: the roof, the office, the meadow or the basement, which is a long way down. The map and `Tab` still take you straight back to the office. |
| The switches next to it | The lights of the front half of the office, and of the back half. Nobody has told us what the taped-over one is for. |
| The brass chime | Everyone has a stretch |
| The edge of the roof | It's a long way down. Get up on the wall with `Space`, or take a run at it. You'll be back at the elevator in no time. |
| The cart by the podium | Take a treat, and give it to an agent with `E`. The bell on it gives everyone one. It's only a treat: agents never get a message about it. |
| A present next to someone's chair | Work they've finished and you haven't checked. Open it with `E`, and you see what it is. It's gone once you've had a look. |
| A treat on someone's desk | Take it off again with `E`. It's in your paw then, so give it to someone else, or press `E` once more to toss it. A balloon goes up to the ceiling and stays there. |
| The bin next to the cart | Clears every desk of treats. `E` again puts them all back. |
| Any water cooler | Fills a paper cup. Drink it with `E`, wherever you are, or give it to an agent like a treat. |
| The red button, and whatever is on the other floors | Find out |

This browser remembers the lights and the treats. Nobody else sees them.

## Reactions

Your paws make the gesture, and the agent you're with or looking at gets the message. They say one sentence back in a speech bubble, or just nod if they have nothing to say.

| Gesture | Tells them |
|---|---|
| Thumb up | Yes, go ahead |
| Clap | Nice work |
| Point | Keep going |
| Point at them | You do it |
| Shrug | Your call; figure it out |
| Thumb down | No, don't do that |
| Pinch | Too long, say it shorter |
| Flat hand | Stop and wait |
| Thumb over your shoulder | Get out: stop now, leave everything as it is. It doesn't end their session; `F` does |
| Wave | How's it going, in one line? |
| Palm up | Show me: make a page or a picture of it, and put it on your monitor |

If an agent is stopped at an approval, a thumb picks its plain "Yes" or its "No". It never picks a "Yes" that allows more than that.

## Who's doing what

| At a desk | Means |
|---|---|
| Hand up with a letter, red monitor | Asking you something |
| Stop sign, red monitor | Stopped at a question, approval or plan. Talk to them to answer it. |
| Parcel by the chair, teal monitor | Finished, and you haven't looked yet |
| A page or picture on the monitor | Something they want you to see. It makes way when they get back to work. |
| Hands down, grey monitor | Just stopped. The office is still reading whether they need you. |
| Hammer, book, spyglass, megaphone, thought bubbles | Editing or running, reading, browsing, delegating, thinking |
| Chicks | Subagents at work |
| Asleep | Nothing needed |
| Lost in grey cloud | herdr can't tell |

Every herdr workspace has its own patch of carpet, everyone there has a cubicle of their own, and nobody ever changes desks. Press `G` to rearrange the place: cubicles with whoever is in them, boards, plants, the mug on a desk. It all stays on its own carpet. Managers sit at the wooden ones. Talk to them to get a report or hand out work; when an agent is fired they get a post-mortem to review. [How it works](docs/how-it-works.md).

## Limits

- Goals and questions are read from Claude Code and Pi sessions. Other agents show only what herdr knows about them.
- Everyone you hire is a Claude Code session with your own settings.
- "Open in herdr" opens Ghostty, on a Mac.
- The clipboard reads a Mac's own counters, so it has nothing to show on Linux.

## Privacy

The server listens on your machine only. The [public page](https://codingcubicle.codyh.xyz) is only files: it puts your office in a frame, which your browser keeps apart from it. To write each goal and post-mortem, it sends the end of that agent's conversation, and any prompt it's stopped at, to Anthropic through your own Claude Code. `bun demo` sends nothing. The microphone is on only while you hold `V`, and your speech is turned into text on your machine.

## License

[AGPL-3.0](LICENSE). Not affiliated with herdr or Anthropic.

The muzak in `web/music` is by [Kevin MacLeod](https://incompetech.com), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), compressed and mixed down to mono. The titles are in [`web/muzak.ts`](web/muzak.ts).
