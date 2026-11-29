import type {
  ConfigReading,
  ConfiguredServer,
} from "#v1/mcp-server/runner/config"

// What the MCP's configuration tools show instead of `env` values, so a read
// doesn't put the tokens in the agent's conversation. Saving the mask keeps
// the stored value. The profile's editor shows the real ones.

export const MASKED_VALUE = "***"

/** `servers` with every `env` value masked. */
export function maskedServers(servers: ConfiguredServer[]): ConfiguredServer[] {
  return servers.map((server) => {
    const env: Record<string, string> = {}
    for (const key of Object.keys(server.env)) env[key] = MASKED_VALUE
    return { ...server, env }
  })
}

/** The value stored under `key`, if the server really has that variable. */
function storedValue(
  stored: ConfiguredServer | undefined,
  key: string
): string | undefined {
  if (stored === undefined || !Object.hasOwn(stored.env, key)) return undefined
  return stored.env[key]
}

/**
 * Puts back the stored value wherever `servers` carry the mask, or refuses
 * the first masked variable with nothing stored under that server's name.
 */
export function restoreMasked(
  servers: ConfiguredServer[],
  stored: ConfiguredServer[]
): ConfigReading {
  const byName = new Map(stored.map((server) => [server.name, server]))
  const restored: ConfiguredServer[] = []
  for (const server of servers) {
    const env: Record<string, string> = {}
    for (const [key, value] of Object.entries(server.env)) {
      if (value !== MASKED_VALUE) {
        env[key] = value
        continue
      }
      const kept = storedValue(byName.get(server.name), key)
      if (kept === undefined) {
        return {
          ok: false,
          problem: `«${server.name}»: «env.${key}» es «${MASKED_VALUE}» y no hay un valor guardado: escribe el valor`,
        }
      }
      env[key] = kept
    }
    restored.push({ ...server, env })
  }
  return { ok: true, servers: restored }
}
