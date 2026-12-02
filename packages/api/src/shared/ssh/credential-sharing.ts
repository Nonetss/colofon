import { db } from "@nonete/db"
import {
  member,
  organization,
  type SshCredential,
  sshCredential,
  sshCredentialShare,
  user,
} from "@nonete/db/schema"
import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { errors } from "#errors"
import { secretsEnabled } from "#lib/crypto/cipher"
import {
  notOwnedBy,
  reachesNoOrganization,
  viewerMembership,
} from "#shared/api-keys/membership"
import { asViewer, type Viewer } from "#shared/api-keys/request"
import type { SharedOrganization } from "#shared/organizations/shares"

// SSH credentials other users share with a user through their
// organizations, which that user may pick for their own servers. A share
// counts only while both the user and the credential's owner are members of
// its organization, so a membership ended by any path hides it at once.

/** A credential shared with a user through one organization. */
export type SharedCredential = {
  credential: SshCredential
  organization: SharedOrganization
  ownerName: string
}

/** How a shared credential is referred to: `<organization>/<name>`. */
export function sharedCredentialReference(
  organizationSlug: string,
  name: string
): string {
  return `${organizationSlug}/${name}`
}

/** Throws unless SSH is configured on this server (it needs the secrets' key). */
export function assertSshEnabled(): void {
  if (secretsEnabled()) return
  throw errors.SERVICE_UNAVAILABLE({
    message: "SSH no está configurado en este servidor",
  })
}

const ownerMembership = alias(member, "ssh_credential_owner_member")

/**
 * The credentials shared with the viewer, once per organization they come
 * through, by organization slug and name. The user's own are among them only
 * for a key that leaves personal resources out. A bare user id reads with no
 * key.
 */
export async function sharedCredentialsOf(
  viewerOrUserId: Viewer | string
): Promise<SharedCredential[]> {
  const viewer = asViewer(viewerOrUserId)
  if (reachesNoOrganization(viewer)) return []
  return await db
    .select({
      credential: sshCredential,
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      ownerName: user.name,
    })
    .from(sshCredentialShare)
    .innerJoin(
      member,
      viewerMembership(viewer, sshCredentialShare.organizationId)
    )
    .innerJoin(
      sshCredential,
      and(
        eq(sshCredential.id, sshCredentialShare.credentialId),
        notOwnedBy(viewer, sshCredential.userId)
      )
    )
    .innerJoin(
      ownerMembership,
      and(
        eq(ownerMembership.organizationId, sshCredentialShare.organizationId),
        eq(ownerMembership.userId, sshCredential.userId)
      )
    )
    .innerJoin(
      organization,
      eq(organization.id, sshCredentialShare.organizationId)
    )
    .innerJoin(user, eq(user.id, sshCredential.userId))
    .orderBy(asc(organization.slug), asc(sshCredential.name))
}

/**
 * Throws `CONFLICT` when another credential named `name` is already shared
 * with one of `organizationIds`: within an organization a shared
 * credential's name is how servers pick it.
 */
export async function assertSharedCredentialNameFree(
  name: string,
  organizationIds: string[],
  credentialId: string
): Promise<void> {
  if (organizationIds.length === 0) return
  const [taken] = await db
    .select({ organizationName: organization.name })
    .from(sshCredentialShare)
    .innerJoin(
      sshCredential,
      eq(sshCredential.id, sshCredentialShare.credentialId)
    )
    .innerJoin(
      organization,
      eq(organization.id, sshCredentialShare.organizationId)
    )
    .where(
      and(
        inArray(sshCredentialShare.organizationId, organizationIds),
        eq(sshCredential.name, name),
        ne(sshCredential.id, credentialId)
      )
    )
    .limit(1)
  if (taken === undefined) return
  throw errors.CONFLICT({
    message: `Ya hay una credencial SSH llamada ${name} compartida con ${taken.organizationName}`,
  })
}
