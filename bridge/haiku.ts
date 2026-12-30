/** One question to Haiku, answered in the shape of `schema`. */
export async function askHaiku<T>({ system, schema, prompt }: { system: string; schema: object; prompt: string }): Promise<T> {
  // Without this the child would report itself to herdr as the agent in whichever pane started the bridge.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("HERDR_")));
  const child = Bun.spawn(
    [
      "claude", "-p",
      "--model", "claude-haiku-5-5",
      "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
      "--tools", "",
      "--output-format", "json",
      "--system-prompt", system,
      "--json-schema", JSON.stringify(schema),
    ],
    { stdin: new Blob([prompt]), stdout: "pipe", stderr: "pipe", env, timeout: 60_000 },
  );
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(err.trim() || out.trim().slice(0, 200) || `claude exited with ${code}`);
  const reply = JSON.parse(out);
  if (reply.is_error || !reply.structured_output) throw new Error(String(reply.result).slice(0, 200));
  return reply.structured_output;
}
