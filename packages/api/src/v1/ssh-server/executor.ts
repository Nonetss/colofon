import { ORPCError } from "@orpc/server"
import { defaultSshClient, type SshClient } from "#lib/ssh"
import {
  deleteGroupByName,
  type SaveGroupInput,
  saveGroupByName,
} from "#v1/ssh-group/store"
import {
  executeSsh,
  type SshCaller,
  type SshCommandInput,
  type SshCommandResult,
} from "#v1/ssh-server/execute"
import {
  deleteServerByName,
  type SavedServer,
  type SaveServerInput,
  saveServerByName,
} from "#v1/ssh-server/store"

// The SSH tools' writes, bound to the caller of one MCP request: run a
// command, save or delete one of their servers or groups. A refusal comes
// back as a message for the agent instead of a thrown error. The procedures
// that write servers and groups need a browser session; these are where an
// API key may.

export type Outcome<T> = { ok: true; value: T } | { ok: false; message: string }

export type SshExecutor = {
  run: (input: SshCommandInput) => Promise<SshCommandResult>
  saveServer: (input: SaveServerInput) => Promise<Outcome<SavedServer>>
  deleteServer: (name: string) => Promise<Outcome<{ id: string }>>
  saveGroup: (
    input: SaveGroupInput
  ) => Promise<Outcome<Awaited<ReturnType<typeof saveGroupByName>>>>
  deleteGroup: (name: string) => Promise<Outcome<{ id: string }>>
}

/** `work`'s value, or its API error as a message. */
async function outcomeOf<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    if (error instanceof ORPCError) return { ok: false, message: error.message }
    throw error
  }
}

export function createSshExecutor(
  caller: SshCaller,
  client: SshClient = defaultSshClient
): SshExecutor {
  const { userId } = caller
  return {
    run: (input) => executeSsh(caller, input, client),
    saveServer: (input) =>
      outcomeOf(() => saveServerByName(userId, input, client)),
    deleteServer: (name) => outcomeOf(() => deleteServerByName(userId, name)),
    saveGroup: (input) => outcomeOf(() => saveGroupByName(userId, input)),
    deleteGroup: (name) => outcomeOf(() => deleteGroupByName(userId, name)),
  }
}
