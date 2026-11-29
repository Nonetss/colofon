import { ORPCError } from "@orpc/server"

// What an MCP executor answers instead of throwing: the value, or the API
// error's message for the agent to read.

export type Outcome<T> = { ok: true; value: T } | { ok: false; message: string }

/** `work`'s value, or its API error as a message for the agent. */
export async function outcomeOf<T>(
  work: () => Promise<T>
): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    if (error instanceof ORPCError) return { ok: false, message: error.message }
    throw error
  }
}
