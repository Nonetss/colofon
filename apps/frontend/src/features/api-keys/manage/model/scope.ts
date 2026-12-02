import type { ApiKeyListItem } from "@/features/api-keys/manage/model/types"

// What an API key reaches, as the form edits it and the list summarises it:
// which of the user's organizations, their own resources, and which kinds of
// action. Reading the documentation is always allowed.

export type ApiKeyScope = ApiKeyListItem["scope"]

export type KeyPermission = NonNullable<ApiKeyScope["permissions"]>[number]

export type PermissionOption = {
  id: KeyPermission
  label: string
  /** Only an admin may give it to a key. */
  adminOnly?: boolean
}

export type PermissionGroup = { area: string; options: PermissionOption[] }

/** The permission catalog, by area, in the order the form shows it. */
export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    area: "Repositorios",
    options: [
      { id: "repositories:manage", label: "Añadir y sincronizar repositorios" },
      { id: "content:edit", label: "Editar y publicar contenido" },
    ],
  },
  {
    area: "Avisos",
    options: [
      { id: "notices:read", label: "Recibir avisos" },
      { id: "notices:send", label: "Enviar, responder y retirar avisos" },
    ],
  },
  {
    area: "Secretos",
    options: [{ id: "secrets:use", label: "Hacer peticiones con secretos" }],
  },
  {
    area: "SSH",
    options: [
      { id: "ssh:run", label: "Ejecutar comandos" },
      { id: "ssh:manage", label: "Gestionar servidores y grupos" },
    ],
  },
  {
    area: "APIs",
    options: [
      { id: "apis:call", label: "Llamar a APIs" },
      { id: "apis:manage", label: "Guardar y borrar APIs" },
    ],
  },
  {
    area: "MCP alojados",
    options: [
      { id: "mcp:call", label: "Usar servidores MCP" },
      {
        id: "mcp:configure",
        label: "Configurar servidores MCP",
        adminOnly: true,
      },
    ],
  },
  {
    area: "Administración",
    options: [{ id: "admin", label: "Administrar el sitio", adminOnly: true }],
  },
]

/** The groups and options a user sees: the admin-only ones only for admins. */
export function permissionGroupsFor(isAdmin: boolean): PermissionGroup[] {
  const groups: PermissionGroup[] = []
  for (const group of PERMISSION_GROUPS) {
    const options = group.options.filter(
      (option) => isAdmin || option.adminOnly !== true
    )
    if (options.length > 0) groups.push({ area: group.area, options })
  }
  return groups
}

/** The scope as the form holds it while it is edited. */
export type ScopeDraft = {
  allOrganizations: boolean
  organizationIds: string[]
  personal: boolean
  allPermissions: boolean
  permissions: KeyPermission[]
}

/** A key that reaches everything its user does: the form's default. */
export function unlimitedDraft(): ScopeDraft {
  return {
    allOrganizations: true,
    organizationIds: [],
    personal: true,
    allPermissions: true,
    permissions: [],
  }
}

/** The draft that starts editing `scope`. */
export function draftOf(scope: ApiKeyScope): ScopeDraft {
  return {
    allOrganizations: scope.organizations === null,
    organizationIds: scope.organizations ?? [],
    personal: scope.personal,
    allPermissions: scope.permissions === null,
    permissions: scope.permissions ?? [],
  }
}

/** The scope `draft` describes, as the API takes it. */
export function scopeOfDraft(draft: ScopeDraft): ApiKeyScope {
  return {
    organizations: organizationsOf(draft),
    personal: draft.personal,
    permissions: permissionsOf(draft),
  }
}

function organizationsOf(draft: ScopeDraft): string[] | null {
  if (draft.allOrganizations) return null
  return draft.organizationIds
}

function permissionsOf(draft: ScopeDraft): KeyPermission[] | null {
  if (draft.allPermissions) return null
  return draft.permissions
}

/** Whether `scope` narrows anything its user reaches. */
export function isLimited(scope: ApiKeyScope): boolean {
  return (
    scope.organizations !== null ||
    !scope.personal ||
    scope.permissions !== null
  )
}

/** `values` with `value` added or taken out. */
export function toggled<T>(values: T[], value: T, checked: boolean): T[] {
  if (checked) return [...values.filter((each) => each !== value), value]
  return values.filter((each) => each !== value)
}

function organizationsText(
  organizations: string[] | null,
  namesById: ReadonlyMap<string, string>
): string {
  if (organizations === null) return "Todas tus organizaciones"
  if (organizations.length === 0) return "Ninguna organización"
  const names = organizations.map((id) => nameOf(namesById, id))
  return `Organizaciones: ${names.join(", ")}`
}

/** An organization's name, or its id once the user has left it. */
function nameOf(namesById: ReadonlyMap<string, string>, id: string): string {
  const name = namesById.get(id)
  if (name === undefined) return id
  return name
}

function permissionsText(permissions: KeyPermission[] | null): string {
  if (permissions === null) return "todos los permisos"
  if (permissions.length === 0) return "solo leer la documentación"
  const labels: string[] = []
  for (const group of PERMISSION_GROUPS) {
    for (const option of group.options) {
      if (permissions.includes(option.id)) labels.push(option.label)
    }
  }
  return `leer la documentación, ${labels.join(", ").toLowerCase()}`
}

/** One line saying what a limited key reaches, for the list. */
export function scopeSummary(
  scope: ApiKeyScope,
  namesById: ReadonlyMap<string, string>
): string {
  const personal = scope.personal ? "tus recursos" : "sin tus recursos"
  return `${organizationsText(scope.organizations, namesById)}, ${personal}; ${permissionsText(scope.permissions)}.`
}
