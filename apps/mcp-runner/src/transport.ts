import { type ChildProcess, spawn } from "node:child_process"
import {
  type JSONRPCMessage,
  ReadBuffer,
  serializeMessage,
  type Transport,
} from "@modelcontextprotocol/client"

// The SDK's `StdioClientTransport` adds part of the runner's own environment
// to the child's and doesn't say how the process ended, so the runner spawns
// its servers with this one: exactly the environment it is given, stderr
// handed to a callback line by line, and the exit code or signal reported.

/** How a hosted server's process is started. */
export type ProcessSpec = {
  command: string
  args: string[]
  /** The child's whole environment: nothing else is inherited. */
  env: Record<string, string>
  cwd: string
}

/** How the process ended: its exit code, or the signal that ended it. */
export type ProcessExit = { code: number | null; signal: string | null }

/** How long `close` waits after closing stdin before killing the process. */
const CLOSE_GRACE_MS = 5_000

export class ProcessTransport implements Transport {
  onclose?: () => void
  onerror?: (error: Error) => void
  onmessage?: (message: JSONRPCMessage) => void

  readonly #spec: ProcessSpec
  readonly #onStderrLine: (line: string) => void
  readonly #onExit: (exit: ProcessExit) => void
  readonly #buffer = new ReadBuffer()
  #child: ChildProcess | undefined
  #stderrRest = ""

  constructor(
    spec: ProcessSpec,
    onStderrLine: (line: string) => void,
    onExit: (exit: ProcessExit) => void
  ) {
    this.#spec = spec
    this.#onStderrLine = onStderrLine
    this.#onExit = onExit
  }

  start(): Promise<void> {
    if (this.#child) throw new Error("The process was already started")
    return new Promise((resolve, reject) => {
      const child = spawn(this.#spec.command, this.#spec.args, {
        env: this.#spec.env,
        cwd: this.#spec.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        shell: false,
      })
      this.#child = child
      child.once("spawn", () => resolve())
      child.once("error", (error) => {
        reject(error)
        this.onerror?.(error)
      })
      child.once("close", (code, signal) => {
        this.#flushStderr()
        this.#child = undefined
        this.#onExit({ code, signal })
        this.onclose?.()
      })
      child.stdin?.on("error", (error) => this.onerror?.(error))
      child.stdout?.on("data", (chunk: Buffer) => this.#readStdout(chunk))
      child.stderr?.on("data", (chunk: Buffer) => this.#readStderr(chunk))
    })
  }

  send(message: JSONRPCMessage): Promise<void> {
    const stdin = this.#child?.stdin
    if (!stdin) return Promise.reject(new Error("The process is not running"))
    return new Promise((resolve) => {
      if (stdin.write(serializeMessage(message))) resolve()
      else stdin.once("drain", () => resolve())
    })
  }

  /** Closes stdin, then kills the process if it hasn't exited in 5 s. */
  async close(): Promise<void> {
    const child = this.#child
    if (!child) return
    const exited = new Promise<void>((resolve) => {
      child.once("close", () => resolve())
    })
    child.stdin?.end()
    const timer = setTimeout(() => child.kill("SIGKILL"), CLOSE_GRACE_MS)
    await exited
    clearTimeout(timer)
    this.#buffer.clear()
  }

  #readStdout(chunk: Buffer) {
    try {
      this.#buffer.append(chunk)
      for (;;) {
        const message = this.#buffer.readMessage()
        if (message === null) return
        this.onmessage?.(message)
      }
    } catch (error) {
      if (error instanceof Error) this.onerror?.(error)
    }
  }

  #readStderr(chunk: Buffer) {
    const lines = (this.#stderrRest + chunk.toString("utf8")).split(/\r?\n/)
    this.#stderrRest = lines.pop() ?? ""
    for (const line of lines) this.#onStderrLine(line)
  }

  #flushStderr() {
    if (this.#stderrRest === "") return
    this.#onStderrLine(this.#stderrRest)
    this.#stderrRest = ""
  }
}
