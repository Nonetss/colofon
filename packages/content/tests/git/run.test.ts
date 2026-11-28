import { describe, expect, test } from "bun:test"
import { tmpdir } from "node:os"
import { spawnGit, spawnGitBytes } from "#git/run"

const options = {
  cwd: tmpdir(),
  env: { ...process.env, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
  timeoutMs: 10_000,
}

describe("a failed git command", () => {
  test.each([
    ["push", ["push", "/no/existe"]],
    ["push", ["-c", "core.hooksPath=/dev/null", "push", "/no/existe"]],
    ["log", ["--git-dir=/no/existe", "log"]],
    ["status", ["-C", "/no/existe", "status"]],
  ])("is named by its subcommand, %s, not by an option", async (name, args) => {
    await expect(spawnGit(args, options)).rejects.toThrow(`git ${name} failed:`)
    await expect(spawnGitBytes(args, options)).rejects.toThrow(
      `git ${name} failed:`
    )
  })
})
