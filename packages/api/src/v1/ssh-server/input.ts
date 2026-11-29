import { isIPv6 } from "node:net"
import { z } from "zod"
import { paginationCursor, paginationLimit } from "#shared/lists/pagination"

const HOST_NAME =
  /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/

/** `value` as a stored host, or a Spanish reason it isn't one. */
export function normalizeHost(
  value: string
): { ok: true; host: string } | { ok: false; message: string } {
  const host = value.trim().toLowerCase()
  if (isIPv6(host)) return { ok: true, host }
  if (HOST_NAME.test(host)) return { ok: true, host }
  if (/^[^:/@\s]+:\d+$/.test(host)) {
    return {
      ok: false,
      message: `Host no válido: ${value}. El puerto va en su propio campo`,
    }
  }
  return {
    ok: false,
    message: `Host no válido: ${value}. Escribe un nombre o una IP, sin usuario, puerto ni ruta`,
  }
}

const host = z
  .string()
  .min(1)
  .max(253)
  .transform((value, ctx) => {
    const normalized = normalizeHost(value)
    if (!normalized.ok) {
      ctx.addIssue({ code: "custom", message: normalized.message })
      return z.NEVER
    }
    return normalized.host
  })
  .describe(
    "Host name, IPv4 or IPv6 address, no scheme, user, port or path; stored lowercase"
  )

const port = z.number().int().min(1).max(65535).describe("SSH port")

export const name = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .describe(
    "Name the agent calls it by: lowercase letters, digits and dashes, unique among the caller's servers"
  )

export const description = z
  .string()
  .max(500)
  .nullable()
  .describe("What the machine is for, shown to agents; null for none")

export const hostKeyFingerprint = z
  .string()
  .regex(
    /^SHA256:[A-Za-z0-9+/]{43}$/,
    "La huella tiene que ser SHA256: seguido de 43 caracteres, como la escribe OpenSSH"
  )
  .describe(
    "SHA-256 fingerprint of the server's host key, as OpenSSH prints it"
  )

const hostKey = z
  .object({
    fingerprint: hostKeyFingerprint,
    algorithm: z
      .string()
      .max(100)
      .nullable()
      .describe(
        "Key algorithm when it was read from the server; null if typed"
      ),
  })
  .describe("The host key the server must present")

const credentialId = z
  .uuid()
  .describe(
    "An SSH credential of the caller's, or one shared with the caller through an organization"
  )

const id = z.uuid().describe("Id of one of the caller's SSH servers")

export const sshServerInput = {
  create: z.object({
    name,
    description: description.default(null),
    host,
    port: port.default(22),
    hostKey,
    credentialId,
  }),
  update: z.object({
    id,
    name: name.optional(),
    description: description.optional(),
    host: host.optional(),
    port: port.optional(),
    hostKey: hostKey
      .optional()
      .describe("Required again when the host or port change"),
    credentialId: credentialId.optional(),
  }),
  delete: z.object({ id }),
  scanHostKey: z.object({ host, port: port.default(22) }),
  usage: z.object({
    serverId: z
      .uuid()
      .optional()
      .describe("Only the calls on this server, one of the caller's"),
    limit: paginationLimit(20, 100),
    cursor: paginationCursor(),
  }),
}
