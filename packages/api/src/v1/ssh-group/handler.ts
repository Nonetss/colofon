import { db } from "@nonete/db"
import { sshServerGroupShare } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { secretsEnabled } from "#lib/crypto/cipher"
import { ownRowsOf, viewerOf } from "#shared/api-keys/request"
import { ownersOrganizations } from "#shared/organizations/shares"
import { requireUserId } from "#shared/procedures/session"
import { assertSshEnabled } from "#shared/ssh/credential-sharing"
import { liveNotifier } from "#v1/live/notifier/notifier"
import type { sshGroupInput } from "#v1/ssh-group/input"
import {
  assertGroupNameFree,
  assertOwnServers,
  assertSharedGroupNameFree,
  deleteGroup,
  findOwnedGroup,
  groupsOf,
  groupTarget,
  insertGroup,
  toGroup,
  updateGroup,
} from "#v1/ssh-group/store/groups"

// The caller's own SSH server groups, from the browser: every write is the
// caller's, a group holds only the caller's servers, and sharing a group
// with organizations is the only way servers are shared. Agents save and
// delete groups through the MCP's tools instead (`store/groups.ts`), never their
// sharing.

export const sshGroupHandler = {
  async list({ context }: { context: Context }) {
    const viewer = viewerOf(context)
    if (!secretsEnabled()) return { enabled: false, groups: [] }
    const groups = await groupsOf(viewer.userId)
    return { enabled: true, groups: ownRowsOf(viewer, groups).map(toGroup) }
  },

  async create({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshGroupInput.create>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    await assertGroupNameFree(userId, input.name, null)
    await assertOwnServers(userId, input.serverIds)
    const id = await insertGroup(userId, input)
    return toGroup(await findOwnedGroup(userId, id))
  },

  async update({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshGroupInput.update>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const current = await findOwnedGroup(userId, input.id)
    if (input.name !== undefined && input.name !== current.name) {
      await assertGroupNameFree(userId, input.name, current.id)
      const organizationIds = current.shares
        .map((share) => share.organization?.id)
        .filter((id) => id !== undefined)
      await assertSharedGroupNameFree(input.name, organizationIds, current.id)
    }
    if (input.serverIds !== undefined) {
      await assertOwnServers(userId, input.serverIds)
    }
    await updateGroup(userId, current.id, input)
    return toGroup(await findOwnedGroup(userId, current.id))
  },

  async delete({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshGroupInput.delete>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const deleted = await deleteGroup(userId, input.id)
    return { id: deleted.id, success: true }
  },

  async share({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshGroupInput.share>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const current = await findOwnedGroup(userId, input.id)
    const wanted = [...new Set(input.organizationIds)]
    const memberships = await ownersOrganizations(userId, wanted)
    if (memberships.length !== wanted.length)
      throw errors.NOT_FOUND({ message: "Organización no encontrada" })
    await assertSharedGroupNameFree(current.name, wanted, current.id)
    // Read before the shares are replaced, so who loses the group hears it.
    const target = groupTarget(userId, current.id)
    const before = await liveNotifier().audience([target])
    await db.transaction(async (tx) => {
      await tx
        .delete(sshServerGroupShare)
        .where(eq(sshServerGroupShare.groupId, current.id))
      if (wanted.length === 0) return
      await tx.insert(sshServerGroupShare).values(
        wanted.map((organizationId) => ({
          groupId: current.id,
          organizationId,
        }))
      )
    })
    liveNotifier().publish({
      users: before,
      targets: [target],
      topics: ["ssh"],
    })
    return toGroup({
      ...current,
      shares: memberships.map((membership) => ({
        organization: membership.organization,
      })),
    })
  },
}
