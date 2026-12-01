import type { db } from "@nonete/db"
import {
  type OpenApi,
  type OpenApiCredential,
  openApiCredential,
} from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import { errors } from "#errors"
import {
  type ApiCredentialSecret,
  type CredentialKind,
  type CredentialPart,
  columnsOf,
  decryptApiCredential,
  encryptApiCredential,
  isCredentialKind,
  type OAuth2Secret,
  partKeyOf,
} from "#v1/openapi/credential/secret"
import type { UpdateInput } from "#v1/openapi/store/apis"

// An API's stored credential under an update: what each part keeps or
// takes, what the update does with the credential, and its write inside the
// API's transaction. The secret parts are decrypted only to merge them.

export function kindOf(kind: string): CredentialKind {
  if (isCredentialKind(kind)) return kind
  return "bearer"
}

export type CredentialUpdate = NonNullable<UpdateInput["credential"]>

export function storedSecret(
  credential: OpenApiCredential | null
): ApiCredentialSecret | null {
  if (credential === null) return null
  return decryptApiCredential(credential)
}

/** The update's part, else the stored one, else a refusal saying which. */
export function partOf(
  written: string | undefined,
  stored: string | null,
  message: string
): string {
  if (written !== undefined) return written
  if (stored !== null) return stored
  throw errors.BAD_REQUEST({ message })
}

/** The stored secret part of a credential of `kind`, if it is one. */
export function storedSecretText(
  stored: ApiCredentialSecret | null,
  kind: CredentialKind
): string | null {
  if (stored === null || stored.kind !== kind) return null
  if (stored.kind === "bearer") return stored.token
  if (stored.kind === "basic") return stored.password
  if (stored.kind === "custom" || stored.kind === "oauth2") return null
  return stored.value
}

export type PartUpdate = Extract<
  CredentialUpdate,
  { kind: "custom" }
>["parts"][number]

/**
 * The parts after an update: each written value replaces the stored one, a
 * part without a value keeps the stored value of the part with the same
 * location and name, and a part with neither is refused.
 */
export function mergedParts(
  parts: PartUpdate[],
  stored: ApiCredentialSecret | null
): CredentialPart[] {
  const values = new Map<string, string>()
  if (stored !== null && stored.kind === "custom") {
    for (const part of stored.parts) values.set(partKeyOf(part), part.value)
  }
  return parts.map((part) => ({
    location: part.location,
    name: part.name,
    value: partOf(
      part.value,
      values.get(partKeyOf(part)) ?? null,
      `Escribe el valor de ${part.name}: no hay uno guardado`
    ),
  }))
}

/** A plain column of the stored credential, kept only within its kind. */
export function storedColumn(
  current: OpenApiCredential | null,
  kind: CredentialKind,
  column: "headerName" | "paramName" | "username"
): string | null {
  if (current === null || current.kind !== kind) return null
  return current[column]
}

type OAuth2Update = Extract<CredentialUpdate, { kind: "oauth2" }>

/** The stored credential when it is an `oauth2` one, else `null`. */
function storedOAuth2(current: OpenApiCredential | null): OAuth2Secret | null {
  const stored = storedSecret(current)
  if (stored === null || stored.kind !== "oauth2") return null
  return stored
}

/** The scope after an update: written, cleared with null, or kept. */
function scopeAfter(
  update: string | null | undefined,
  stored: OAuth2Secret | null
): string | null {
  if (update !== undefined) return update
  if (stored === null) return null
  return stored.scope
}

function clientAuthAfter(
  update: OAuth2Update["clientAuth"],
  stored: OAuth2Secret | null
): OAuth2Secret["clientAuth"] {
  if (update !== undefined) return update
  if (stored === null) return "body"
  return stored.clientAuth
}

/**
 * The stored client secret, only while the token URL stays the one it was
 * saved for: pointing the URL elsewhere would send it there, so a new URL
 * needs the secret written again.
 */
function clientSecretOf(
  update: OAuth2Update,
  stored: OAuth2Secret | null,
  tokenUrl: string
): string {
  if (update.clientSecret !== undefined) return update.clientSecret
  if (stored === null) {
    throw errors.BAD_REQUEST({
      message: "Escribe el client secret: no hay uno guardado",
    })
  }
  if (stored.tokenUrl !== tokenUrl) {
    throw errors.BAD_REQUEST({
      message:
        "Escribe el client secret: la URL del token cambió y el guardado no se envía a otra",
    })
  }
  return stored.clientSecret
}

/** An `oauth2` credential after an update, as `mergedSecret` merges. */
export function mergedOAuth2(
  update: OAuth2Update,
  current: OpenApiCredential | null
): OAuth2Secret {
  const stored = storedOAuth2(current)
  const tokenUrl = partOf(
    update.tokenUrl,
    stored?.tokenUrl ?? null,
    "Escribe la URL del token"
  )
  return {
    kind: "oauth2",
    tokenUrl,
    clientId: partOf(
      update.clientId,
      stored?.clientId ?? null,
      "Escribe el client id"
    ),
    clientSecret: clientSecretOf(update, stored, tokenUrl),
    scope: scopeAfter(update.scope, stored),
    clientAuth: clientAuthAfter(update.clientAuth, stored),
  }
}

/**
 * The credential after an update: what the update writes replaces the
 * stored part, what it leaves out keeps it, and a new or changed kind needs
 * it all.
 */
export function mergedSecret(
  update: CredentialUpdate,
  current: OpenApiCredential | null
): ApiCredentialSecret {
  if (update.kind === "custom") {
    return {
      kind: "custom",
      parts: mergedParts(update.parts, storedSecret(current)),
    }
  }
  if (update.kind === "oauth2") return mergedOAuth2(update, current)
  const stored = storedSecretText(storedSecret(current), update.kind)
  if (update.kind === "bearer") {
    return {
      kind: "bearer",
      token: partOf(
        update.token,
        stored,
        "Escribe el token: no hay uno guardado"
      ),
    }
  }
  if (update.kind === "basic") {
    return {
      kind: "basic",
      username: partOf(
        update.username,
        storedColumn(current, "basic", "username"),
        "Escribe el usuario"
      ),
      password: partOf(
        update.password,
        stored,
        "Escribe la contraseña: no hay una guardada"
      ),
    }
  }
  const value = partOf(
    update.value,
    stored,
    "Escribe el valor: no hay uno guardado"
  )
  if (update.kind === "header") {
    return {
      kind: "header",
      headerName: partOf(
        update.headerName,
        storedColumn(current, "header", "headerName"),
        "Escribe el nombre de la cabecera"
      ),
      value,
    }
  }
  return {
    kind: "query",
    paramName: partOf(
      update.paramName,
      storedColumn(current, "query", "paramName"),
      "Escribe el nombre del parámetro"
    ),
    value,
  }
}

/** What an update does with the credential, decided before writing. */
export type CredentialChange =
  | { kind: "keep"; secret: ApiCredentialSecret | null }
  | { kind: "remove" }
  | { kind: "write"; secret: ApiCredentialSecret }

export function credentialChangeOf(
  update: CredentialUpdate | null | undefined,
  current: OpenApiCredential | null
): CredentialChange {
  if (update === undefined) {
    return { kind: "keep", secret: storedSecret(current) }
  }
  if (update === null) return { kind: "remove" }
  return { kind: "write", secret: mergedSecret(update, current) }
}

export function secretAfter(
  change: CredentialChange
): ApiCredentialSecret | null {
  if (change.kind === "remove") return null
  return change.secret
}

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

export function writtenCredential(
  row: OpenApiCredential | undefined
): OpenApiCredential {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({
    message: "API credential write returned no row",
  })
}

export async function insertCredential(
  tx: Tx,
  api: OpenApi,
  secret: ApiCredentialSecret
): Promise<OpenApiCredential> {
  // Generated here so the ciphertext can be bound to the row's id.
  const id = crypto.randomUUID()
  const [row] = await tx
    .insert(openApiCredential)
    .values({
      id,
      apiId: api.id,
      userId: api.userId,
      ...columnsOf(secret),
      ciphertext: encryptApiCredential(secret, { id, userId: api.userId }),
    })
    .returning()
  return writtenCredential(row)
}

/** Writes `change` for the API `api` inside `tx`. */
export async function writeCredential(
  tx: Tx,
  api: OpenApi,
  current: OpenApiCredential | null,
  change: CredentialChange
): Promise<OpenApiCredential | null> {
  if (change.kind === "keep") return current
  if (change.kind === "remove") {
    await tx
      .delete(openApiCredential)
      .where(eq(openApiCredential.apiId, api.id))
    return null
  }
  if (current === null) return insertCredential(tx, api, change.secret)
  const [row] = await tx
    .update(openApiCredential)
    .set({
      ...columnsOf(change.secret),
      ciphertext: encryptApiCredential(change.secret, current),
    })
    .where(eq(openApiCredential.id, current.id))
    .returning()
  return writtenCredential(row)
}

/** A new API's whole credential: every part of its kind must be given. */
export function newCredentialOf(
  credential: CredentialUpdate | null | undefined
): ApiCredentialSecret | null {
  if (credential === undefined || credential === null) return null
  return mergedSecret(credential, null)
}
