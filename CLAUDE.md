# Working here

Several agents work on this project at once, and the office on `localhost:4747` runs straight from the main checkout.

- **Never edit the main checkout.** Before your first edit, even a one-line fix: `git worktree add ../coding-cubicle-<topic> -b <topic> main`, then `bun install` there. Unfinished edits in the main checkout run in the live office, mix with other agents' work and block everyone's merge.
- **Finished means live.** When a piece of work is done and tried out, commit it and run `bun run ship` from your worktree. That merges main in, runs the checks, updates main, pushes to GitHub, restarts the office, and publishes the public page if `site/` changed. This is standing permission from the owner: don't ask whether to commit, merge, push or restart, and don't report work as finished before it's shipped.
- **Promo** (anything made for posting: films, pictures, copy) goes in `promo/` in your worktree, then `bun run share`. That puts it in the Google Drive folder the owner's other assistants work from, and in the main checkout's `promo/`. `bun film` and `ship` do it by themselves. Git ignores `promo/`, so what you don't share is lost with your worktree. Say what a new file is in `docs/promo.md`.
- **`ship` stopped?** It says why. Resolve conflicts so both sides' work survives, commit, and run it again. Don't merge, push or restart by hand instead.
- **Someone else's uncommitted edits** are theirs. Don't commit, stash or discard them. Ask the agent who made them, not the owner.
- **Clean up in a command of its own**, after the ship, never chained to the commit. Delete with `"${DIR:?}"/*`, not `$DIR/*`: Claude Code stops to ask the owner about the second one, and holds up everything chained to it.
- **Afterwards**, remove your worktree and branch: `git worktree remove ../coding-cubicle-<topic> && git branch -d <topic>`.
