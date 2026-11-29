import { type Outcome, outcomeOf } from "#shared/procedures/outcome"
import {
  deleteGroupByName,
  type SavedGroup,
  type SaveGroupInput,
  saveGroupByName,
} from "#v1/ssh-group/store/groups"

// The SSH tools' group writes, bound to the caller of one MCP request: save
// or delete one of their server groups. A refusal comes back as a message
// for the agent instead of a thrown error. The procedures that write groups
// need a browser session; this is where an API key may.

export type SshGroupExecutor = {
  saveGroup: (input: SaveGroupInput) => Promise<Outcome<SavedGroup>>
  deleteGroup: (name: string) => Promise<Outcome<{ id: string }>>
}

export function createSshGroupExecutor(userId: string): SshGroupExecutor {
  return {
    saveGroup: (input) => outcomeOf(() => saveGroupByName(userId, input)),
    deleteGroup: (name) => outcomeOf(() => deleteGroupByName(userId, name)),
  }
}
