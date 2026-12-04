// The hints each tool declares about what it does: whether it only reads,
// whether it can destroy, and whether it reaches outside this site.

/** Every tool only reads the documentation, and the same call answers the same. */
export const annotations = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: false,
}

/** The editing tools that read fetch the repository's branch from its remote. */
export const sourceAnnotations = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: true,
}

/** `commit_files` pushes to the repository's remote. */
export const commitAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
}

/** The `request` tool writes on the user's services and reaches outside. */
export const requestAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
}

/**
 * `ssh_save_server` stores a server and may read its host key over the
 * network; `api_save` stores an API and downloads its document.
 */
export const sshSaveServerAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
}

/** `ssh_save_group` replaces a group's servers; the same call again changes nothing. */
export const sshSaveGroupAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}

/** `ssh_delete_server`, `ssh_delete_group` and `api_delete` delete one of the caller's. */
export const sshDeleteAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
}

/**
 * `mcp_call` runs a tool of a third-party server, which may write anywhere
 * that server reaches.
 */
export const mcpCallAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
}

/**
 * `mcp_save_config` replaces every hosted server of the admin's, and saving
 * the same JSON again changes nothing.
 */
export const mcpSaveConfigAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
}

/**
 * The `sync` tool writes the backend's clone and reaches the git remote, and
 * syncing again just checks out the same commit.
 */
export const syncAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
}

/**
 * The `add_repository` tool stores a repository and reaches its git remote;
 * adding the same slug again is refused.
 */
export const addRepositoryAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
}

/**
 * `notify` and `notice_reply` store a notice, and `notices` marks the
 * caller's notices received, so a second call answers something else; none
 * leaves the site.
 */
export const noticeAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}

/** `notice_withdraw` stops a notice reaching those who haven't received it. */
export const noticeWithdrawAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
}

/**
 * `update_repository` overwrites a repository's settings and reaches its new
 * git remote; the same change again leaves it as it is.
 */
export const updateRepositoryAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: true,
}
