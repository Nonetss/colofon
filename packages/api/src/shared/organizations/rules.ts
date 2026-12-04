import type { RoleName } from "@nonete/auth/permissions"
import { z } from "zod"

// What the admin and the members' organization features share: the slug
// rules and the built-in role names.

/** An organization slug: lowercase letters, digits and hyphens. */
export function organizationSlug() {
  return z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones")
}

/** The built-in organization roles, from most to least powerful. */
export const ROLE_NAMES = [
  "owner",
  "admin",
  "member",
] as const satisfies readonly RoleName[]
