import { defaultSshClient, type SshClient } from "#lib/ssh/client"
import { type Outcome, outcomeOf } from "#shared/procedures/outcome"
import {
  runSshCommand,
  type SshCaller,
  type SshCommandInput,
  type SshCommandResult,
} from "#v1/ssh-server/mcp/command"
import {
  deleteServerByName,
  type SavedServer,
  type SaveServerInput,
  saveServerByName,
} from "#v1/ssh-server/store/servers"

// The SSH tools' server writes, bound to the caller of one MCP request: run
// a command, save or delete one of their servers. A refusal comes back as a
// message for the agent instead of a thrown error. The procedures that write
// servers need a browser session; this is where an API key may. The group
// writes are `v1/ssh-group/mcp/executor.ts`.

export type SshServerExecutor = {
  run: (input: SshCommandInput) => Promise<SshCommandResult>
  saveServer: (input: SaveServerInput) => Promise<Outcome<SavedServer>>
  deleteServer: (name: string) => Promise<Outcome<{ id: string }>>
}

export function createSshServerExecutor(
  caller: SshCaller,
  client: SshClient = defaultSshClient
): SshServerExecutor {
  const { userId } = caller
  return {
    run: (input) => runSshCommand(caller, input, client),
    saveServer: (input) =>
      outcomeOf(() => saveServerByName(userId, input, client)),
    deleteServer: (name) => outcomeOf(() => deleteServerByName(userId, name)),
  }
}
