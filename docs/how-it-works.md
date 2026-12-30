# How it works

`bridge/` polls herdr's socket and follows each session's transcript, then streams one snapshot per change to `web/`. herdr owns sessions, sections and state; the only things stored here, in `data/`, are seats and the last goal per session.

In `web/`, `building.ts` builds the floor, `signage.ts` letters it, `office.ts` the furniture and monitors, `villager.ts` the people, and `player.ts` is you. `kit.ts` holds the shared material and textures. Every model is made in code.

## Goals

Goals, asks and task lists are written by `claude -p` with Haiku when a turn starts or ends, and at most every 2 minutes while an agent works. That sends the end of each conversation, Pi sessions included, to Anthropic.

The server refuses requests from other sites, because the page can type into your agents.

## Voice

While you hold `V`, `web/microphone.ts` records; when you let go, `bridge/voice.ts` hands the recording to whisper.cpp and the words go to the agent like a typed message. The recording is never saved. If the agent is waiting for an approval, nothing is sent. The hearing range is kept in the browser.

## Seats

A new section takes the free area nearest the elevator, a hire takes the first free desk in their section's area, and a section with more than six people gets a second area. The floor grows away from the elevator as areas are needed. The rules are in `bridge/seating.ts` and the floor plan in `bridge/floor.ts`.

## The demo and the film

`demo/office.ts` is the invented office behind `bun demo`. `bun film` walks through it with a clock of its own, one picture per frame, and writes `docs/demo.gif`, `docs/social.png` and a `promo/` folder. It needs ffmpeg and `bunx playwright install chromium`.
