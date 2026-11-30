import type { AnyAuthMethod, AuthenticationType, Prompt } from "ssh2"
import type { SshLogin } from "#lib/ssh/client"

// How a credential logs in. A password answers both `password` and
// `keyboard-interactive`, because some servers (UniFi OS among them) only
// offer the second one and ask for the password there. ssh2 asks the plan for
// the next attempt after each refusal, with the methods the server still
// offers; the plan tries only what the server offers and remembers that list,
// so a refused login can say which methods the server wanted.

/** The answers to one keyboard-interactive round: the password to every hidden prompt, nothing to a visible one. */
export function keyboardAnswers(prompts: Prompt[], password: string): string[] {
  return prompts.map((prompt) => {
    if (prompt.echo === true) return ""
    return password
  })
}

function attemptsFor(login: SshLogin): AnyAuthMethod[] {
  if (login.kind === "password") {
    return [
      {
        type: "password",
        username: login.username,
        password: login.password,
      },
      {
        type: "keyboard-interactive",
        username: login.username,
        prompt: (_name, _instructions, _lang, prompts, finish) => {
          finish(keyboardAnswers(prompts, login.password))
        },
      },
    ]
  }
  if (login.passphrase === null) {
    return [
      { type: "publickey", username: login.username, key: login.privateKey },
    ]
  }
  return [
    {
      type: "publickey",
      username: login.username,
      key: login.privateKey,
      passphrase: login.passphrase,
    },
  ]
}

function credentialName(login: SshLogin): string {
  if (login.kind === "password") return "contraseña"
  return "clave"
}

/** The login attempts of one connection, in order, and what the server offered. */
export class SshAuthPlan {
  private readonly login: SshLogin
  private readonly pending: AnyAuthMethod[]
  private offered: AuthenticationType[] | null = null

  constructor(login: SshLogin) {
    this.login = login
    this.pending = attemptsFor(login)
  }

  /**
   * The next attempt, or `false` when none is left. `methodsLeft` is what the
   * server offers after the last refusal; ssh2 passes `null` before the first
   * attempt, when nothing is known yet.
   */
  next(methodsLeft: AuthenticationType[] | null): AnyAuthMethod | false {
    if (methodsLeft !== null) this.offered = methodsLeft
    const offered = this.offered
    const index = this.pending.findIndex(
      (attempt) => offered === null || offered.includes(attempt.type)
    )
    if (index === -1) return false
    const [attempt] = this.pending.splice(index, 1)
    if (attempt === undefined) return false
    return attempt
  }

  /** The Spanish message for a refused login, naming the server's methods when the credential fits none. */
  refusal(place: string): string {
    const offered = this.offered
    const fits = attemptsFor(this.login).some(
      (attempt) => offered === null || offered.includes(attempt.type)
    )
    if (offered !== null && offered.length > 0 && !fits) {
      return `El servidor ${place} no deja entrar a ${this.login.username} con ${credentialName(this.login)}: solo acepta ${offered.join(", ")}`
    }
    return `El servidor ${place} ha rechazado el inicio de sesión de ${this.login.username}`
  }
}
