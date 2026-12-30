/**
 * Claude Code stops to ask the owner about deleting `$DIR/*` or `$DIR/{a,b}`, since an empty $DIR makes that `/*`.
 * Nobody may be there to answer, and whatever is chained to it, like a commit, waits and is then refused too.
 * This sends the command back at once, with the way to write it that can't go wrong.
 */
const { tool_input } = await Bun.stdin.json();
const risky = /\brm\s[^;&|\n]*?"?\$(?:\w+|\{\w+\})"?\/(?:\{|\*(?=[\s;&|)"'`]|$))/;
if (risky.test(tool_input.command)) {
  console.error('Not run, nothing in it was. Deleting $DIR/* or $DIR/{a,b} would stop to ask the owner, because an empty $DIR makes it /*. Write "${DIR:?}"/* instead, which fails when $DIR is empty, and run the command again. Don\'t ask the owner about it.');
  process.exit(2);
}
