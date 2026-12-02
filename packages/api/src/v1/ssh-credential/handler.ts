import { db } from "@nonete/db"
import {
  type SshCredential,
  sshCredential,
  sshCredentialShare,
  sshServer,
} from "@nonete/db/schema"
import { and, eq } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { secretsEnabled } from "#lib/crypto/cipher"
import { parsePrivateKey } from "#lib/ssh/keys"
import { ownRowsOf, viewerOf } from "#shared/api-keys/request"
import {
  organizationsOf,
  ownersOrganizations,
  type SharedOrganization,
} from "#shared/organizations/shares"
import { toIso } from "#shared/procedures/dates"
import { assertFound } from "#shared/procedures/not-found"
import { requireUserId } from "#shared/procedures/session"
import {
  type CredentialSecret,
  decryptCredentialSecret,
  encryptCredentialSecret,
} from "#shared/ssh/credential-secret"
import {
  assertSharedCredentialNameFree,
  assertSshEnabled,
  type SharedCredential,
  sharedCredentialReference,
  sharedCredentialsOf,
} from "#shared/ssh/credential-sharing"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"
import type { sshCredentialInput } from "#v1/ssh-credential/input"
import type { sshCredentialOutput } from "#v1/ssh-credential/output"

// The caller's own SSH credentials: every write filters by owner, so another
// user's credential reads as not found, and a member of an organization one
// is shared with only lists it and picks it for their servers. The password,
// key and passphrase go in encrypted and never come out; only an SSH
// connection decrypts them. Each write pushes `ssh` to everyone who sees
// the credential.

type CredentialOutput = z.infer<typeof sshCredentialOutput.credential>
type SharedCredentialOutput = z.infer<
  typeof sshCredentialOutput.sharedCredential
>
type SecretUpdate = NonNullable<
  z.infer<typeof sshCredentialInput.update>["secret"]
>
type ServerRef = { id: string; name: string; credentialId: string | null }

const NOT_FOUND = "Credencial SSH no encontrada"
const DUPLICATE_NAME = "Ya tienes una credencial SSH con ese nombre"

function kindOf(row: SshCredential): "password" | "key" {
  if (row.kind === "key") return "key"
  return "password"
}

/** What both lists show of a credential: never a secret part. */
function credentialFields(row: SshCredential) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    username: row.username,
    kind: kindOf(row),
    hasPassphrase: row.hasPassphrase,
    publicKeyFingerprint: row.publicKeyFingerprint,
    unreadable: decryptCredentialSecret(row) === null,
  }
}

function toCredential(
  row: SshCredential,
  organizations: SharedOrganization[],
  servers: ServerRef[]
): CredentialOutput {
  return {
    ...credentialFields(row),
    organizations,
    servers: servers
      .filter((server) => server.credentialId === row.id)
      .map((server) => ({ id: server.id, name: server.name })),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

function toSharedCredential(shared: SharedCredential): SharedCredentialOutput {
  return {
    ...credentialFields(shared.credential),
    organization: shared.organization,
    ownerName: shared.ownerName,
    reference: sharedCredentialReference(
      shared.organization.slug,
      shared.credential.name
    ),
  }
}

/** The caller's servers, to tell which of their credentials each uses. */
async function serversOf(userId: string): Promise<ServerRef[]> {
  return await db
    .select({
      id: sshServer.id,
      name: sshServer.name,
      credentialId: sshServer.credentialId,
    })
    .from(sshServer)
    .where(eq(sshServer.userId, userId))
    .orderBy(sshServer.name)
}

/** One of `userId`'s credentials, with the organizations it is shared with. */
async function findOwned(userId: string, id: string) {
  const row = await db.query.sshCredential.findFirst({
    where: { id, userId },
    with: { shares: { with: { organization: true } } },
  })
  return assertFound(row, NOT_FOUND)
}

async function assertNameFree(
  userId: string,
  name: string,
  exceptId: string | null
): Promise<void> {
  const [existing] = await db
    .select({ id: sshCredential.id })
    .from(sshCredential)
    .where(and(eq(sshCredential.userId, userId), eq(sshCredential.name, name)))
  if (existing && existing.id !== exceptId) {
    throw errors.CONFLICT({ message: DUPLICATE_NAME })
  }
}

/** The columns a secret writes beside its ciphertext, once its key parses. */
function keyColumns(secret: CredentialSecret) {
  if (secret.kind === "password") {
    return { publicKeyFingerprint: null, hasPassphrase: false }
  }
  const parsed = parsePrivateKey(secret.privateKey, secret.passphrase)
  if (parsed.ok) {
    return {
      publicKeyFingerprint: parsed.fingerprint,
      hasPassphrase: secret.passphrase !== null,
    }
  }
  if (parsed.reason === "needs-passphrase") {
    throw errors.BAD_REQUEST({
      message: "La clave privada está cifrada: escribe su frase de paso",
    })
  }
  if (parsed.reason === "bad-passphrase") {
    throw errors.BAD_REQUEST({
      message: "La frase de paso no abre la clave privada",
    })
  }
  throw errors.BAD_REQUEST({
    message:
      "La clave privada no es válida: pégala entera, en formato OpenSSH o PEM",
  })
}

function keptPassword(stored: CredentialSecret | null): string {
  if (stored?.kind === "password") return stored.password
  throw errors.BAD_REQUEST({
    message: "Escribe la contraseña: no hay una guardada",
  })
}

function keptKey(stored: CredentialSecret | null): {
  privateKey: string
  passphrase: string | null
} {
  if (stored?.kind === "key") return stored
  throw errors.BAD_REQUEST({
    message: "Pega la clave privada: no hay una guardada",
  })
}

/**
 * The secret after an update: what the update writes replaces the stored
 * part, what it leaves out keeps it, and a change of kind needs it all.
 */
function mergedSecret(
  update: SecretUpdate,
  stored: CredentialSecret | null
): CredentialSecret {
  if (update.kind === "password") {
    if (update.password !== undefined) {
      return { kind: "password", password: update.password }
    }
    return { kind: "password", password: keptPassword(stored) }
  }
  const privateKey = update.privateKey
  const passphrase = update.passphrase
  if (privateKey !== undefined && passphrase !== undefined) {
    return { kind: "key", privateKey, passphrase }
  }
  const kept = keptKey(stored)
  if (privateKey !== undefined) {
    return { kind: "key", privateKey, passphrase: kept.passphrase }
  }
  if (passphrase !== undefined) {
    return { kind: "key", privateKey: kept.privateKey, passphrase }
  }
  return { kind: "key", ...kept }
}

/** The columns an update's secret rewrites, or none without one. */
function replacedSecret(
  update: SecretUpdate | undefined,
  current: SshCredential
) {
  if (update === undefined) return undefined
  const secret = mergedSecret(update, decryptCredentialSecret(current))
  return {
    kind: secret.kind,
    ...keyColumns(secret),
    ciphertext: encryptCredentialSecret(secret, current),
  }
}

/** A credential as the live notifier reaches who sees it. */
function credentialTarget(userId: string, id: string): LiveTarget {
  return { kind: "ssh_credential", id, ownerId: userId }
}

function writtenRow(row: SshCredential | undefined): SshCredential {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({
    message: "SSH credential write returned no row",
  })
}

export const sshCredentialHandler = {
  async list({ context }: { context: Context }) {
    const viewer = viewerOf(context)
    const { userId } = viewer
    if (!secretsEnabled())
      return { enabled: false, credentials: [], shared: [] }
    const [rows, servers, shared] = await Promise.all([
      db.query.sshCredential.findMany({
        where: { userId },
        with: { shares: { with: { organization: true } } },
        orderBy: { name: "asc" },
      }),
      serversOf(userId),
      sharedCredentialsOf(viewer),
    ])
    return {
      enabled: true,
      credentials: ownRowsOf(viewer, rows).map((row) =>
        toCredential(row, organizationsOf(row.shares), servers)
      ),
      shared: shared.map(toSharedCredential),
    }
  },

  async create({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshCredentialInput.create>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const columns = keyColumns(input.secret)
    await assertNameFree(userId, input.name, null)
    // Generated here so the ciphertext can be bound to the row's id.
    const id = crypto.randomUUID()
    const [row] = await db
      .insert(sshCredential)
      .values({
        id,
        userId,
        name: input.name,
        description: input.description,
        username: input.username,
        kind: input.secret.kind,
        ...columns,
        ciphertext: encryptCredentialSecret(input.secret, { id, userId }),
      })
      .returning()
    const created = writtenRow(row)
    liveNotifier().publish({
      targets: [credentialTarget(userId, created.id)],
      topics: ["ssh"],
    })
    return toCredential(created, [], [])
  },

  async update({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshCredentialInput.update>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const current = await findOwned(userId, input.id)
    const organizations = organizationsOf(current.shares)
    const replaced = replacedSecret(input.secret, current)
    if (input.name !== undefined && input.name !== current.name) {
      await assertNameFree(userId, input.name, current.id)
      await assertSharedCredentialNameFree(
        input.name,
        organizations.map((each) => each.id),
        current.id
      )
    }
    const [row] = await db
      .update(sshCredential)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && {
          description: input.description,
        }),
        ...(input.username !== undefined && { username: input.username }),
        ...replaced,
      })
      .where(
        and(eq(sshCredential.id, current.id), eq(sshCredential.userId, userId))
      )
      .returning()
    const updated = writtenRow(row)
    liveNotifier().publish({
      targets: [credentialTarget(userId, updated.id)],
      topics: ["ssh"],
    })
    return toCredential(updated, organizations, await serversOf(userId))
  },

  async delete({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshCredentialInput.delete>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const current = await findOwned(userId, input.id)
    // Only the owner's own servers block it: a member's server that used
    // it through a share is left without a credential.
    const using = (await serversOf(userId)).filter(
      (server) => server.credentialId === current.id
    )
    if (using.length > 0) {
      throw errors.CONFLICT({
        message: `La usan ${using.length} de tus servidores: cámbiales la credencial antes de borrarla`,
      })
    }
    // Read before the delete takes its shares with it.
    const before = await liveNotifier().audience([
      credentialTarget(userId, current.id),
    ])
    const [row] = await db
      .delete(sshCredential)
      .where(
        and(eq(sshCredential.id, current.id), eq(sshCredential.userId, userId))
      )
      .returning({ id: sshCredential.id })
    const deleted = assertFound(row, NOT_FOUND)
    liveNotifier().publish({
      users: new Set([userId, ...before]),
      topics: ["ssh"],
    })
    return { id: deleted.id, success: true }
  },

  async share({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshCredentialInput.share>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const current = await findOwned(userId, input.id)
    const wanted = [...new Set(input.organizationIds)]
    const memberships = await ownersOrganizations(userId, wanted)
    if (memberships.length !== wanted.length)
      throw errors.NOT_FOUND({ message: "Organización no encontrada" })
    await assertSharedCredentialNameFree(current.name, wanted, current.id)
    // Read before the shares are replaced, so who loses it hears it.
    const target = credentialTarget(userId, current.id)
    const before = await liveNotifier().audience([target])
    await db.transaction(async (tx) => {
      await tx
        .delete(sshCredentialShare)
        .where(eq(sshCredentialShare.credentialId, current.id))
      if (wanted.length === 0) return
      await tx.insert(sshCredentialShare).values(
        wanted.map((organizationId) => ({
          credentialId: current.id,
          organizationId,
        }))
      )
    })
    liveNotifier().publish({
      users: before,
      targets: [target],
      topics: ["ssh"],
    })
    return toCredential(
      current,
      organizationsOf(memberships),
      await serversOf(userId)
    )
  },
}
