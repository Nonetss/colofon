// Running the git CLI: stdout back, stderr in the error, killed after a
// timeout. The callers pass the environment that pins git to one clone.

export type SpawnGitOptions = {
  cwd: string
  env: Record<string, string | undefined>
  timeoutMs: number
}

/** The subcommand of `args`, past git's own options, to name a failure by. */
function subcommandOf(args: string[]): string | undefined {
  return args.find((arg, index) => {
    const former = args[index - 1]
    return !arg.startsWith("-") && former !== "-c" && former !== "-C"
  })
}

/** Runs git and returns its stdout, throwing with its stderr on failure. */
export async function spawnGit(
  args: string[],
  options: SpawnGitOptions
): Promise<string> {
  const child = Bun.spawn(["git", ...args], {
    cwd: options.cwd,
    env: options.env,
    stdout: "pipe",
    stderr: "pipe",
    signal: AbortSignal.timeout(options.timeoutMs),
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (exitCode !== 0) {
    throw new Error(`git ${subcommandOf(args)} failed: ${stderr.trim()}`)
  }
  return stdout
}

/** Like `spawnGit`, with stdout as the bytes git wrote. */
export async function spawnGitBytes(
  args: string[],
  options: SpawnGitOptions
): Promise<Uint8Array> {
  const child = Bun.spawn(["git", ...args], {
    cwd: options.cwd,
    env: options.env,
    stdout: "pipe",
    stderr: "pipe",
    signal: AbortSignal.timeout(options.timeoutMs),
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).bytes(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (exitCode !== 0) {
    throw new Error(`git ${subcommandOf(args)} failed: ${stderr.trim()}`)
  }
  return stdout
}
