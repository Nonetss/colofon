// The admin's hosted MCP configuration as text: the JSON of VS Code's or
// Cursor's MCP settings, read into servers with every problem named in
// Spanish (the screen shows it as is), and written back under `mcpServers`.

/** One server as the configuration declares it. */
export type ConfiguredServer = {
  name: string
  command: string
  args: string[]
  env: Record<string, string>
}

export type ConfigReading =
  | { ok: true; servers: ConfiguredServer[] }
  | { ok: false; problem: string }

/** The most servers one admin can configure. */
export const MAX_SERVERS = 50

const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/

const ENTRY_KEYS = new Set(["command", "args", "env", "type"])

const ROOT_KEYS = ["mcpServers", "servers"] as const

/** Whether `name` is a valid server name: also what the API checks. */
export function isServerName(name: string): boolean {
  return NAME_PATTERN.test(name)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
}

function failed(problem: string): ConfigReading {
  return { ok: false, problem }
}

type EntryReading =
  | { ok: true; server: ConfiguredServer }
  | { ok: false; problem: string }

function readEntry(name: string, value: unknown): EntryReading {
  const at = `«${name}»`
  if (!isServerName(name)) {
    return {
      ok: false,
      problem: `El nombre ${at} no es válido: usa minúsculas, números, - y _, empezando por una letra o un número, hasta 64 caracteres`,
    }
  }
  if (!isRecord(value)) {
    return { ok: false, problem: `${at} debe ser un objeto` }
  }
  if ("url" in value || (value.type !== undefined && value.type !== "stdio")) {
    return {
      ok: false,
      problem: `${at} es un servidor remoto: solo se pueden instalar servidores locales (con «command»)`,
    }
  }
  const unknownKey = Object.keys(value).find((key) => !ENTRY_KEYS.has(key))
  if (unknownKey !== undefined) {
    return {
      ok: false,
      problem: `${at}: la clave «${unknownKey}» no se admite (solo «command», «args», «env» y «type»)`,
    }
  }
  const { command, args, env } = value
  if (typeof command !== "string" || command.trim() === "") {
    return { ok: false, problem: `${at}: falta «command» o no es un texto` }
  }
  if (args !== undefined && !isStringArray(args)) {
    return { ok: false, problem: `${at}: «args» debe ser una lista de textos` }
  }
  if (env !== undefined && !isRecord(env)) {
    return { ok: false, problem: `${at}: «env» debe ser un objeto` }
  }
  const variables: Record<string, string> = {}
  for (const [key, variable] of Object.entries(env ?? {})) {
    if (typeof variable !== "string") {
      return {
        ok: false,
        problem: `${at}: el valor de «env.${key}» debe ser un texto`,
      }
    }
    variables[key] = variable
  }
  return {
    ok: true,
    server: { name, command, args: args ?? [], env: variables },
  }
}

/** Reads the configuration text into servers, or the first problem. */
export function readConfig(text: string): ConfigReading {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    const reason = error instanceof Error ? error.message : "error de sintaxis"
    return failed(`El JSON no es válido: ${reason}`)
  }
  if (!isRecord(parsed)) {
    return failed("La configuración debe ser un objeto JSON")
  }
  const present = ROOT_KEYS.filter((key) => key in parsed)
  if (present.length === 2) {
    return failed(
      "Pon los servidores en «mcpServers» o en «servers», no en los dos"
    )
  }
  const [rootKey] = present
  if (rootKey === undefined) {
    return failed("Falta «mcpServers» (o «servers», como en VS Code)")
  }
  const otherKey = Object.keys(parsed).find((key) => key !== rootKey)
  if (otherKey !== undefined) {
    return failed(`La clave «${otherKey}» no se admite`)
  }
  const entries = parsed[rootKey]
  if (!isRecord(entries)) {
    return failed(`«${rootKey}» debe ser un objeto con un servidor por clave`)
  }
  const names = Object.keys(entries)
  if (names.length > MAX_SERVERS) {
    return failed(`Como mucho se pueden instalar ${MAX_SERVERS} servidores`)
  }
  const servers: ConfiguredServer[] = []
  for (const name of names) {
    const reading = readEntry(name, entries[name])
    if (!reading.ok) return failed(reading.problem)
    servers.push(reading.server)
  }
  return { ok: true, servers }
}

/** The configuration text for `servers`, by name, under `mcpServers`. */
export function writeConfig(servers: ConfiguredServer[]): string {
  const entries: Record<string, Record<string, unknown>> = {}
  const sorted = servers.toSorted((a, b) => a.name.localeCompare(b.name))
  for (const server of sorted) {
    const entry: Record<string, unknown> = { command: server.command }
    if (server.args.length > 0) entry.args = server.args
    if (Object.keys(server.env).length > 0) entry.env = server.env
    entries[server.name] = entry
  }
  return JSON.stringify({ mcpServers: entries }, null, 2)
}
