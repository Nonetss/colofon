import type {
  SshCredentialCreateInput,
  SshCredentialItem,
  SshCredentialUpdateInput,
  SshGroupCreateInput,
  SshGroupItem,
  SshGroupUpdateInput,
  SshServerCreateInput,
  SshServerItem,
  SshServerUpdateInput,
} from "@/features/ssh/manage/model/types"

// The state of the three SSH forms and what each sends. Passwords, keys and
// passphrases are write-only: an edited credential starts with them empty,
// which means "keep the stored one", because the API never sends them.

const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const FINGERPRINT_PATTERN = /^SHA256:[A-Za-z0-9+/]{43}$/
const NAME_PROBLEM =
  "Usa minúsculas, números y guiones, empezando por letra o número"

export type CredentialKind = "password" | "key"

export interface CredentialFormValues {
  name: string
  description: string
  username: string
  kind: CredentialKind
  password: string
  privateKey: string
  passphrase: string
  organizationIds: string[]
}

export function emptyCredentialForm(): CredentialFormValues {
  return {
    name: "",
    description: "",
    username: "",
    kind: "password",
    password: "",
    privateKey: "",
    passphrase: "",
    organizationIds: [],
  }
}

export function credentialFormFrom(
  credential: SshCredentialItem
): CredentialFormValues {
  return {
    ...emptyCredentialForm(),
    name: credential.name,
    description: credential.description ?? "",
    username: credential.username,
    kind: credential.kind,
    organizationIds: credential.organizations.map((each) => each.id),
  }
}

function orNull(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === "") return null
  return trimmed
}

/** A pasted key keeps its own line breaks, only the edges trimmed. */
function keyText(value: string): string {
  return `${value.trim()}\n`
}

/** Whether the form must carry the whole password or key. */
function needsSecret(
  credential: SshCredentialItem | null,
  values: CredentialFormValues
): boolean {
  if (credential === null) return true
  if (credential.unreadable) return true
  return credential.kind !== values.kind
}

export type CredentialProblems = Partial<
  Record<"name" | "username" | "password" | "privateKey", string>
>

export function credentialFormProblems(
  credential: SshCredentialItem | null,
  values: CredentialFormValues
): CredentialProblems {
  const problems: CredentialProblems = {}
  if (!NAME_PATTERN.test(values.name.trim())) problems.name = NAME_PROBLEM
  if (!/^[^\s]+$/.test(values.username.trim())) {
    problems.username = "Escribe el usuario, sin espacios"
  }
  if (!needsSecret(credential, values)) return problems
  if (values.kind === "password" && values.password === "") {
    problems.password = "Escribe la contraseña"
  }
  if (values.kind === "key" && values.privateKey.trim() === "") {
    problems.privateKey = "Pega la clave privada"
  }
  return problems
}

function createSecret(
  values: CredentialFormValues
): SshCredentialCreateInput["secret"] {
  if (values.kind === "password") {
    return { kind: "password", password: values.password }
  }
  return {
    kind: "key",
    privateKey: keyText(values.privateKey),
    passphrase: orNull(values.passphrase),
  }
}

export function credentialCreateInput(
  values: CredentialFormValues
): SshCredentialCreateInput {
  return {
    name: values.name.trim(),
    description: orNull(values.description),
    username: values.username.trim(),
    secret: createSecret(values),
  }
}

/** What an edit changes of the secret parts; nothing when none was typed. */
function updateSecret(
  credential: SshCredentialItem,
  values: CredentialFormValues
): SshCredentialUpdateInput["secret"] {
  if (needsSecret(credential, values)) return createSecret(values)
  if (values.kind === "password") {
    if (values.password === "") return undefined
    return { kind: "password", password: values.password }
  }
  // A new key carries its own passphrase, empty for none.
  if (values.privateKey.trim() !== "") return createSecret(values)
  if (values.passphrase === "") return undefined
  return { kind: "key", passphrase: values.passphrase }
}

export function credentialUpdateInput(
  credential: SshCredentialItem,
  values: CredentialFormValues
): SshCredentialUpdateInput {
  const secret = updateSecret(credential, values)
  const input: SshCredentialUpdateInput = {
    id: credential.id,
    name: values.name.trim(),
    description: orNull(values.description),
    username: values.username.trim(),
  }
  if (secret === undefined) return input
  return { ...input, secret }
}

export interface ServerFormValues {
  name: string
  description: string
  host: string
  port: string
  fingerprint: string
  /** Known when the key was read from the server, null when typed. */
  algorithm: string | null
  credentialId: string
}

export function emptyServerForm(): ServerFormValues {
  return {
    name: "",
    description: "",
    host: "",
    port: "22",
    fingerprint: "",
    algorithm: null,
    credentialId: "",
  }
}

export function serverFormFrom(server: SshServerItem): ServerFormValues {
  return {
    name: server.name,
    description: server.description ?? "",
    host: server.host,
    port: String(server.port),
    fingerprint: server.hostKeyFingerprint,
    algorithm: server.hostKeyAlgorithm,
    credentialId: server.credential?.id ?? "",
  }
}

/** The port typed, or `null` when it isn't one. */
export function portOf(value: string): number | null {
  if (!/^\d{1,5}$/.test(value.trim())) return null
  const port = Number(value.trim())
  if (port < 1 || port > 65535) return null
  return port
}

/** The port typed, or `fallback` when it isn't one. */
function portOr(value: string, fallback: number): number {
  const port = portOf(value)
  if (port === null) return fallback
  return port
}

export type ServerProblems = Partial<
  Record<"name" | "host" | "port" | "fingerprint" | "credentialId", string>
>

export function serverFormProblems(values: ServerFormValues): ServerProblems {
  const problems: ServerProblems = {}
  if (!NAME_PATTERN.test(values.name.trim())) problems.name = NAME_PROBLEM
  if (values.host.trim() === "") problems.host = "Escribe el host o la IP"
  if (portOf(values.port) === null) {
    problems.port = "Un número entre 1 y 65535"
  }
  if (!FINGERPRINT_PATTERN.test(values.fingerprint.trim())) {
    problems.fingerprint = "Lee la clave del servidor o pega su huella SHA256:…"
  }
  if (values.credentialId === "") {
    problems.credentialId = "Elige con qué credencial entra"
  }
  return problems
}

function hostKeyOf(values: ServerFormValues) {
  return { fingerprint: values.fingerprint.trim(), algorithm: values.algorithm }
}

export function serverCreateInput(
  values: ServerFormValues
): SshServerCreateInput {
  return {
    name: values.name.trim(),
    description: orNull(values.description),
    host: values.host.trim(),
    port: portOf(values.port) ?? 22,
    hostKey: hostKeyOf(values),
    credentialId: values.credentialId,
  }
}

export function serverUpdateInput(
  server: SshServerItem,
  values: ServerFormValues
): SshServerUpdateInput {
  const input: SshServerUpdateInput = {
    id: server.id,
    name: values.name.trim(),
    description: orNull(values.description),
    host: values.host.trim(),
    port: portOr(values.port, server.port),
    credentialId: values.credentialId,
  }
  if (values.fingerprint.trim() === server.hostKeyFingerprint) return input
  return { ...input, hostKey: hostKeyOf(values) }
}

export interface GroupFormValues {
  name: string
  description: string
  serverIds: string[]
  organizationIds: string[]
}

export function emptyGroupForm(): GroupFormValues {
  return { name: "", description: "", serverIds: [], organizationIds: [] }
}

export function groupFormFrom(group: SshGroupItem): GroupFormValues {
  return {
    name: group.name,
    description: group.description ?? "",
    serverIds: group.servers.map((server) => server.id),
    organizationIds: group.organizations.map((each) => each.id),
  }
}

export function groupFormProblems(
  values: GroupFormValues
): Partial<Record<"name", string>> {
  if (NAME_PATTERN.test(values.name.trim())) return {}
  return { name: NAME_PROBLEM }
}

export function groupCreateInput(values: GroupFormValues): SshGroupCreateInput {
  return {
    name: values.name.trim(),
    description: orNull(values.description),
    serverIds: values.serverIds,
  }
}

export function groupUpdateInput(
  group: SshGroupItem,
  values: GroupFormValues
): SshGroupUpdateInput {
  return { id: group.id, ...groupCreateInput(values) }
}
