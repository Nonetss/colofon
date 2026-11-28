import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import {
  type CallToolResult,
  Client,
  type Tool,
} from "@modelcontextprotocol/client"
import type { Logger } from "pino"
import { type ProcessExit, ProcessTransport } from "@/transport"

// The hosted servers' processes: at most one per server id, started on the
// first request that needs it, shared by every request while it runs, and
// stopped when its configuration changes, when asked, or after a while
// without requests. The runner knows nothing about users: every request
// brings the server's configuration, and its revision says when it changed.

/** What the backend sends about a server with every request. */
export type ServerConfig = {
  /** Shown in errors and logs. */
  name: string
  /** Changes whenever `command`, `args` or `env` do. */
  revision: string
  command: string
  args: string[]
  env: Record<string, string>
}

export type ServerStatus = "stopped" | "starting" | "running" | "failed"

/** What the runner knows about a server. */
export type ServerState = {
  id: string
  status: ServerStatus
  startedAt: string | null
  toolCount: number | null
  failure: string | null
  stderr: string[]
}

export type RunnerErrorCode =
  | "START_FAILED"
  | "TIMEOUT"
  | "UNKNOWN_TOOL"
  | "CALL_FAILED"

/** A refusal or failure the API answers with its code, never with values. */
export class RunnerError extends Error {
  readonly code: RunnerErrorCode
  readonly stderr: string[]

  constructor(code: RunnerErrorCode, message: string, stderr: string[] = []) {
    super(message)
    this.code = code
    this.stderr = stderr
  }
}

export type PoolOptions = {
  /** Holds every server's working folder and the shared caches. */
  dataDir: string
  /** The `PATH` the servers get, to find `uvx`, `npx` and the rest. */
  path: string
  idleMs: number
  startTimeoutMs: number
  callTimeoutMs: number
  listTimeoutMs: number
  logger: Logger
}

/** How many stderr lines a server keeps. */
const STDERR_LINES = 100

/** A value shorter than this is not masked: it would mask ordinary words. */
const MIN_MASKED_LENGTH = 4

type Live = {
  client: Client
  transport: ProcessTransport
  tools: Tool[]
  startedAt: Date
}

type Entry = {
  id: string
  config: ServerConfig
  status: ServerStatus
  /** The process being started or running; unset once it has exited. */
  transport: ProcessTransport | undefined
  starting: Promise<Live> | undefined
  live: Live | undefined
  failure: string | null
  stderr: string[]
  busy: number
  lastUsed: number
  stopping: boolean
}

/** `text` with every value of `env` replaced by `***`. */
export function maskValues(text: string, env: Record<string, string>): string {
  let masked = text
  for (const value of Object.values(env)) {
    if (value.length < MIN_MASKED_LENGTH) continue
    masked = masked.replaceAll(value, "***")
  }
  return masked
}

function describeExit({ code, signal }: ProcessExit): string {
  if (signal !== null) return `the process was ended by ${signal}`
  return `the process exited with code ${code}`
}

function reasonOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/** Rejects with `onTimeout()` when `promise` hasn't settled in `ms`. */
async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  onTimeout: () => Error
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), ms)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

function seconds(ms: number): string {
  return `${Math.round(ms / 1000)} s`
}

export class ServerPool {
  readonly #options: PoolOptions
  readonly #entries = new Map<string, Entry>()
  readonly #sweeper: ReturnType<typeof setInterval>

  constructor(options: PoolOptions) {
    this.#options = options
    this.#sweeper = setInterval(
      () => this.#sweep(),
      Math.min(60_000, options.idleMs)
    )
    this.#sweeper.unref()
  }

  /** The server's tools, starting its process when it isn't running. */
  async listTools(id: string, config: ServerConfig): Promise<Tool[]> {
    return await this.#use(id, config, async (live) => live.tools)
  }

  /** Calls one of the server's tools and returns its result unchanged. */
  async callTool(
    id: string,
    config: ServerConfig,
    name: string,
    args: Record<string, unknown>
  ): Promise<CallToolResult> {
    return await this.#use(id, config, async (live, entry) => {
      await this.#assertTool(live, entry, name)
      const timeoutMs = this.#options.callTimeoutMs
      const call = live.client.callTool(
        { name, arguments: args },
        // Past ours, so ours is the one that answers.
        { timeout: timeoutMs + 1_000 }
      )
      try {
        return await withTimeout(
          call,
          timeoutMs,
          () =>
            new RunnerError(
              "TIMEOUT",
              `The call to "${name}" on "${config.name}" timed out after ${seconds(timeoutMs)}`
            )
        )
      } catch (error) {
        if (error instanceof RunnerError) throw error
        throw new RunnerError(
          "CALL_FAILED",
          maskValues(
            `The call to "${name}" on "${config.name}" failed: ${reasonOf(error)}`,
            config.env
          ),
          entry.stderr
        )
      }
    })
  }

  /** The state of each of `ids`; an id never seen is `stopped`. */
  states(ids: string[]): ServerState[] {
    return ids.map((id) => this.#state(id))
  }

  /** Stops the server's process at once; a call in flight then fails. */
  async stop(id: string): Promise<void> {
    const entry = this.#entries.get(id)
    if (!entry) return
    const transport = entry.transport
    entry.stopping = true
    entry.live = undefined
    entry.starting = undefined
    entry.transport = undefined
    entry.status = "stopped"
    if (transport) await transport.close()
    entry.stopping = false
  }

  /** Stops every process, for the runner's shutdown. */
  async stopAll(): Promise<void> {
    clearInterval(this.#sweeper)
    await Promise.all([...this.#entries.keys()].map((id) => this.stop(id)))
  }

  #state(id: string): ServerState {
    const entry = this.#entries.get(id)
    if (!entry) {
      return {
        id,
        status: "stopped",
        startedAt: null,
        toolCount: null,
        failure: null,
        stderr: [],
      }
    }
    return {
      id,
      status: entry.status,
      startedAt: this.#startedAt(entry),
      toolCount: this.#toolCount(entry),
      failure: entry.failure,
      stderr: entry.stderr.map((line) => maskValues(line, entry.config.env)),
    }
  }

  #startedAt(entry: Entry): string | null {
    if (!entry.live) return null
    return entry.live.startedAt.toISOString()
  }

  #toolCount(entry: Entry): number | null {
    if (!entry.live) return null
    return entry.live.tools.length
  }

  async #use<T>(
    id: string,
    config: ServerConfig,
    run: (live: Live, entry: Entry) => Promise<T>
  ): Promise<T> {
    const live = await this.#acquire(id, config)
    const entry = this.#entries.get(id)
    if (!entry || entry.live !== live) {
      throw new RunnerError(
        "CALL_FAILED",
        `The server "${config.name}" stopped before the request ran`
      )
    }
    entry.busy += 1
    entry.lastUsed = Date.now()
    try {
      return await run(live, entry)
    } finally {
      entry.busy -= 1
      entry.lastUsed = Date.now()
    }
  }

  /** The running process for `config`, started or restarted as needed. */
  async #acquire(id: string, config: ServerConfig): Promise<Live> {
    for (;;) {
      const entry = this.#entries.get(id)
      if (!entry) return await this.#start(id, config)
      if (entry.config.revision === config.revision) {
        if (entry.live) return entry.live
        if (entry.starting) return await entry.starting
        return await this.#start(id, config)
      }
      if (!entry.live && !entry.starting) return await this.#start(id, config)
      this.#options.logger.info(
        { server: id, name: config.name },
        "configuration changed, restarting"
      )
      await this.stop(id)
    }
  }

  /** Registers the start synchronously, so concurrent requests share it. */
  #start(id: string, config: ServerConfig): Promise<Live> {
    const entry: Entry = {
      id,
      config,
      status: "starting",
      transport: undefined,
      starting: undefined,
      live: undefined,
      failure: null,
      stderr: [],
      busy: 0,
      lastUsed: Date.now(),
      stopping: false,
    }
    this.#entries.set(id, entry)
    const starting = this.#launch(entry)
    entry.starting = starting
    return starting
  }

  async #launch(entry: Entry): Promise<Live> {
    const { config } = entry
    const folder = join(this.#options.dataDir, "servers", entry.id)
    await mkdir(folder, { recursive: true })
    const transport = new ProcessTransport(
      {
        command: config.command,
        args: config.args,
        env: this.#processEnv(folder, config),
        cwd: folder,
      },
      (line) => this.#pushStderr(entry, line),
      (exit) => this.#exited(entry, transport, exit)
    )
    entry.transport = transport
    this.#options.logger.info(
      { server: entry.id, name: config.name, command: config.command },
      "starting server"
    )
    const client = new Client({ name: "colofon-mcp-runner", version: "1.0.0" })
    const timeoutMs = this.#options.startTimeoutMs
    try {
      const live = await withTimeout(
        this.#connect(client, transport),
        timeoutMs,
        () =>
          new RunnerError(
            "TIMEOUT",
            `The server "${config.name}" didn't start within ${seconds(timeoutMs)}`
          )
      )
      if (entry.transport !== transport) {
        await transport.close()
        throw new RunnerError(
          "START_FAILED",
          `The server "${config.name}" was stopped while it started`
        )
      }
      entry.live = live
      entry.status = "running"
      entry.starting = undefined
      return live
    } catch (error) {
      throw await this.#startFailed(entry, transport, error)
    }
  }

  async #connect(client: Client, transport: ProcessTransport): Promise<Live> {
    await client.connect(transport)
    const tools = await this.#listAll(client)
    return { client, transport, tools, startedAt: new Date() }
  }

  async #startFailed(
    entry: Entry,
    transport: ProcessTransport,
    error: unknown
  ): Promise<RunnerError> {
    const exitFailure = entry.failure
    await transport.close()
    const { config } = entry
    if (error instanceof RunnerError && error.code === "START_FAILED") {
      return error
    }
    const reason = this.#startReason(error, exitFailure)
    // A stop during the start already left the entry `stopped`.
    if (entry.status !== "stopped") {
      entry.status = "failed"
      entry.failure = maskValues(reason, config.env)
      entry.starting = undefined
      entry.transport = undefined
    }
    this.#options.logger.warn(
      { server: entry.id, name: config.name, reason: entry.failure },
      "server failed to start"
    )
    if (error instanceof RunnerError) {
      return new RunnerError(error.code, error.message, entry.stderr)
    }
    return new RunnerError(
      "START_FAILED",
      maskValues(
        `The server "${config.name}" failed to start: ${reason}`,
        config.env
      ),
      entry.stderr
    )
  }

  /** The process's exit when it ended during the start, else the error. */
  #startReason(error: unknown, exitFailure: string | null): string {
    if (exitFailure !== null) return exitFailure
    return reasonOf(error)
  }

  async #listAll(client: Client): Promise<Tool[]> {
    const tools: Tool[] = []
    let cursor: string | undefined
    do {
      const page = await client.listTools(
        { cursor },
        { timeout: this.#options.listTimeoutMs }
      )
      tools.push(...page.tools)
      cursor = page.nextCursor
    } while (cursor !== undefined)
    return tools
  }

  /** Refreshes the tool list once before refusing an unknown tool. */
  async #assertTool(live: Live, entry: Entry, name: string): Promise<void> {
    if (live.tools.some((tool) => tool.name === name)) return
    live.tools = await this.#listAll(live.client)
    if (live.tools.some((tool) => tool.name === name)) return
    throw new RunnerError(
      "UNKNOWN_TOOL",
      `The server "${entry.config.name}" has no tool "${name}"`
    )
  }

  #processEnv(folder: string, config: ServerConfig): Record<string, string> {
    const { dataDir, path } = this.#options
    return {
      PATH: path,
      HOME: folder,
      UV_CACHE_DIR: join(dataDir, "cache", "uv"),
      UV_PYTHON_INSTALL_DIR: join(dataDir, "python"),
      UV_TOOL_DIR: join(dataDir, "uv-tools"),
      npm_config_cache: join(dataDir, "cache", "npm"),
      XDG_CACHE_HOME: join(dataDir, "cache"),
      ...config.env,
    }
  }

  #pushStderr(entry: Entry, line: string) {
    entry.stderr.push(line)
    if (entry.stderr.length > STDERR_LINES) {
      entry.stderr.splice(0, entry.stderr.length - STDERR_LINES)
    }
  }

  #exited(entry: Entry, transport: ProcessTransport, exit: ProcessExit) {
    if (entry.transport !== transport) return
    entry.transport = undefined
    entry.live = undefined
    if (entry.stopping) return
    entry.status = "failed"
    entry.failure = describeExit(exit)
    this.#options.logger.warn(
      { server: entry.id, name: entry.config.name, failure: entry.failure },
      "server exited"
    )
  }

  #sweep() {
    const now = Date.now()
    for (const entry of this.#entries.values()) {
      if (!entry.live || entry.busy > 0) continue
      if (now - entry.lastUsed < this.#options.idleMs) continue
      this.#options.logger.info(
        { server: entry.id, name: entry.config.name },
        "stopping idle server"
      )
      void this.stop(entry.id)
    }
  }
}
