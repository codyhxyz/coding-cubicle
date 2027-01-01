# How it works

`bridge/` polls herdr's socket and follows each session's transcript, then streams one snapshot per change to `web/`. herdr owns sessions, sections and state; the only things stored here, in `data/`, are seats, the last goal per session, what you've already looked at and post-mortems.

herdr calls an agent done until you've been to its terminal. The office can't tell it that you read the result here, so `bridge/looked.ts` remembers it, by the number herdr gives everything that gets finished. Opening the present by someone's chair counts as looking, and so does talking to them.

In `web/`, `building.ts` builds the floor, `signage.ts` letters it, `office.ts` the furniture and monitors, `villager.ts` the people, `poof.ts` the sparkles they come and go in, and `player.ts` is you. `kit.ts` holds the shared material and textures. Every model is made in code.

## Goals

Goals, asks, what each ask holds up, the facts behind it and task lists are written by `claude -p` with Haiku when a turn starts or ends, and at most every 2 minutes while an agent works. That sends the end of each conversation, Pi sessions included, and any prompt on screen, to Anthropic. The page shows those first; an agent's full message stays folded until you open it.

The server refuses requests from other sites, because the page can type into your agents.

## Prompts

When an agent stops at a menu in its terminal (a question, an approval, a plan), the session file says nothing about it until it's answered. So `bridge/prompt.ts` reads the menu off the screen, and answers by moving the terminal's own cursor and pressing Enter. An answer is refused if the menu has changed since you saw it.

An agent with a menu open counts as blocked, even when herdr calls it idle, as it does for questions with checkboxes.

## Reactions

`web/reactions.ts` says what each one tells an agent, `web/wheel.ts` is the wheel, and `web/hands.ts` is your paws, drawn over the room from their own camera. The pictures on the wheel are the same paws. A reaction is sent like a typed message, except at a menu, where a thumb can only pick an option that is exactly "Yes" or starts with "No".

## Showing you something

"Show me" goes out with a request added by `bridge/aloud.ts`: say one sentence back, make a page or a picture, and put it on the monitor with a command, from inside the agent's herdr pane:

```sh
bun bridge/show.ts http://localhost:4747 page.html "What it is"
```

Hires learn the command when they start, so they can also use it unasked. `bridge/exhibits.ts` keeps a copy in `data/shown`, one per agent, until they show something else or leave, and photographs a page with the Mac's own WebKit for the monitor. It has to be one file: a self-contained `.html` page, or a picture.

The office can type into every agent, so a page an agent made is never treated as part of it. It's served and framed in a sandbox without an origin, and the office refuses anything that asks for something from there.

## Listening

While you hold `V`, whoever hears you nods when you pause after saying something, and now and then at a word you lean on. `web/attention.ts` works that out in the page from how loud the microphone is, measured against the room. How deep a nod is, how often it repeats and when they blink follow studies of people listening, named in that file, and everyone nods a little differently each time. Otherwise their head rests: one that sways by itself is unnerving.

## Hiring and firing

`bridge/staff.ts` does both through herdr. A hire is a `claude` session in a new tab of the area's workspace. A new branch is a new workspace, in the folder of that name beside this project or one level up, or a new folder if there is none.

Jobs are herdr agent names: `employee-2`, `manager-1`, `assistant-manager`. Hires start with the instructions in `bridge/roles/` added to their system prompt: everyone learns how to use the podium, and managers get their job, which lets them read, prompt and hire, and tells them never to fire anyone or answer for you. That is an instruction, not a lock.

Firing closes the pane. The transcript stays on disk, and Haiku writes a post-mortem from it into `data/post-mortems/`, with the command that brings the session back. The area's manager and the assistant manager are then asked to review it, once they can be typed to.

## Voice

While you hold `V`, `web/microphone.ts` records; when you let go, `bridge/voice.ts` hands the recording to whisper.cpp and the words go to the agent like a typed message. The recording is never saved. `web/spectrum.ts` draws your voice while you talk.

What you say out loud goes out with a short request added by `bridge/aloud.ts`: begin with one spoken sentence back. The first thing the agent writes after that is what it says in its speech bubble, cut to one sentence, and `web/chatter.ts` shows it. The request is left out of everything the office shows or summarizes. While an agent is in the middle of something it hears you at its next step, so if nothing comes within 25 seconds it turns back to its work, and speaks up later. Agents whose session the office can't read never say anything back, and neither does anyone who hears you through the podium's microphone, because that would be everyone at once. What you say into a menu in their terminal only gets a nod.

While the words of that sentence pop up, `web/babble.ts` gives them a voice: a short made-up vowel for every other word, always the same for the same sentence. How high it is depends on the species, which has its `voice` in `web/animals.ts`, and on the coat. You hear at most the two nearest, only while their bubble is on your screen, and nothing at all from 4.5 metres. It's silent while the microphone is on.

If the agent's terminal is waiting on a choice that takes no words of yours, nothing is sent. With `Shift`, everyone in range gets the same message, except agents that are waiting at a prompt: what you tell everyone isn't an answer to it. The hearing range is kept in the browser.

Asked to stop with `SIGTERM`, which is how `ship.sh` restarts it, the office waits until nobody is talking: from when you press `V` until your words have been delivered. The page says so every 1.5 seconds, so one that disappears holds nothing up for more than 5. Don't restart it with `launchctl kickstart -k`: launchd kills whatever hasn't stopped after a minute, also in the middle of a sentence. An open page gets itself a new copy after a restart, once you aren't talking or typing and nobody has anything left to say to you.

## The radio

`web/muzak.ts` has the channels and plays them the same everywhere, through a filter that makes them sound like ceiling speakers. It starts once you walk in, because browsers allow no sound before that, and goes silent while the microphone is on. In the elevator it gets muffled and fades, and on the other floors you hear `web/ambience.ts` instead: wind and the city on the roof, birds and a breeze in the meadow, and drips and a snore in the basement. `web/radio.ts` is the radio. The channel is kept in the browser.

## The podium

While the podium's microphone is on, your hearing range is the entire office. Everything else about talking stays the same, including that agents at a prompt are left out.

Agents take the podium with a command, from inside their herdr pane:

```bash
bun bridge/podium.ts http://localhost:4747 "What everyone should know"
```

They disappear from their desk in a poof, turn up at the microphone, and go back once there's been time to read what they said. Everyone you hire is told about it. Any other agent can use it once you give them that command. Their message says which agent it's from and that it isn't from you. Both ways go through `/address` in `bridge/server.ts`.

## The clipboard

While you hold the clipboard, `bridge/vitals.ts` reads CPU and memory every 2 seconds. While you don't, it reads nothing. An agent's share is the shell in their herdr pane and every process started from it: Claude, its tools, builds and servers. An area's share also counts the workspace's terminals that have no agent in them. Something that detached itself from its terminal is only in the total for the whole Mac.

The numbers mean what they mean in Activity Monitor. 100% CPU is one core, and memory is each process's footprint, compressed memory included. Anything that takes a fifth of the machine turns red.

## Seats

A new section takes the free area nearest the elevator, a hire takes the first free desk in their section's area, and a section with more than six people gets a second area. Its manager sits at the east end, and the assistant manager by the elevator. The floor grows away from the elevator as areas are needed. The rules are in `bridge/seating.ts` and the floor plan in `bridge/floor.ts`.

Where the furniture stands is in `bridge/layout.ts`, and only what you've moved is saved, in `data/seating.json`. The page and the bridge go by the same rules: furniture has to fit on its area's carpet, what's on a desk has to fit on that desk, and nothing can stand in anything else. Someone new gets the nearest free spot if you've put something where their desk would go. If there's none left, that area goes back to how it was at first.

## The public page

`site/` is codingcubicle.codyh.xyz: files on Cloudflare, with nothing of anybody's office in them. It puts `http://localhost:4747` in a frame, so each visitor gets the office on their own computer, in the version they have. Chrome and Firefox ask them first. Safari never shows a page from your own computer inside a public one, so there the button is a link to it.

The frame is another origin, so the page around it can't read or press anything in it. The office in turn only opens in a frame when `web/front.ts` has heard from the public page's address. In anyone else's frame it stays shut, because they could lay their own page over it and have you press things you can't see.

`bun run site` builds it. `ship.sh` puts it online when it has changed.

## The demo and the film

`demo/office.ts` is the invented office, and `demo/town.ts` is what happens in it. `bun demo` serves it. `bun film` walks through it with a clock of its own, one picture per frame, and writes `docs/demo.gif`, `docs/social.png` and a `promo/` folder. It needs ffmpeg and `bunx playwright install chromium`.

`promo/` isn't in git. Its home is a Google Drive folder that the owner's other assistants can read too. `share.sh` copies new promo there and brings back what others added, and puts a copy of the source next to it. It runs after every film and every ship. `docs/promo.md` is the page in that folder that says what's what.
