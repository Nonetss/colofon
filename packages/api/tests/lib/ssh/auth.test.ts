import { describe, expect, test } from "bun:test"
import { keyboardAnswers, SshAuthPlan } from "#lib/ssh/auth"
import type { SshLogin } from "#lib/ssh/client"

const PASSWORD: SshLogin = {
  kind: "password",
  username: "root",
  password: "s3creta",
}

const KEY: SshLogin = {
  kind: "key",
  username: "deploy",
  privateKey: "-----BEGIN OPENSSH PRIVATE KEY-----",
  passphrase: null,
}

const PLACE = "10.0.0.1:22"

function typeOf(attempt: ReturnType<SshAuthPlan["next"]>): string | false {
  if (attempt === false) return false
  return attempt.type
}

describe("keyboardAnswers", () => {
  test("answers every hidden prompt with the password and a visible one with nothing", () => {
    expect(
      keyboardAnswers(
        [
          { prompt: "Password:", echo: false },
          { prompt: "Name:", echo: true },
          { prompt: "Again:" },
        ],
        "s3creta"
      )
    ).toEqual(["s3creta", "", "s3creta"])
  })
})

describe("SshAuthPlan.next", () => {
  test("a password tries password first, then keyboard-interactive", () => {
    const plan = new SshAuthPlan(PASSWORD)

    expect(typeOf(plan.next(null))).toBe("password")
    expect(typeOf(plan.next(["password", "keyboard-interactive"]))).toBe(
      "keyboard-interactive"
    )
    expect(plan.next(["password", "keyboard-interactive"])).toBe(false)
  })

  test("skips password when the server only offers keyboard-interactive", () => {
    const plan = new SshAuthPlan(PASSWORD)

    expect(typeOf(plan.next(["publickey", "keyboard-interactive"]))).toBe(
      "keyboard-interactive"
    )
    expect(plan.next(["publickey", "keyboard-interactive"])).toBe(false)
  })

  test("the keyboard-interactive attempt answers the server's prompts with the password", () => {
    const plan = new SshAuthPlan(PASSWORD)
    plan.next(null)
    const attempt = plan.next(["keyboard-interactive"])
    if (attempt === false || attempt.type !== "keyboard-interactive") {
      throw new Error("expected a keyboard-interactive attempt")
    }
    let answers: string[] = []

    attempt.prompt("", "", "", [{ prompt: "Password:", echo: false }], (a) => {
      answers = a
    })

    expect(answers).toEqual(["s3creta"])
  })

  test("a key tries only publickey", () => {
    const plan = new SshAuthPlan(KEY)

    expect(plan.next(null)).toMatchObject({
      type: "publickey",
      username: "deploy",
    })
    expect(plan.next(["publickey", "password"])).toBe(false)
  })

  test("gives up at once when the server offers nothing the credential answers", () => {
    expect(new SshAuthPlan(KEY).next(["password"])).toBe(false)
  })
})

describe("SshAuthPlan.refusal", () => {
  test("names the server's methods when the credential fits none of them", () => {
    const plan = new SshAuthPlan(PASSWORD)
    plan.next(null)
    plan.next(["publickey"])

    expect(plan.refusal(PLACE)).toBe(
      "El servidor 10.0.0.1:22 no deja entrar a root con contraseña: solo acepta publickey"
    )
  })

  test("a key refused by a server that wants a password says so", () => {
    const plan = new SshAuthPlan(KEY)
    plan.next(null)
    plan.next(["password", "keyboard-interactive"])

    expect(plan.refusal(PLACE)).toBe(
      "El servidor 10.0.0.1:22 no deja entrar a deploy con clave: solo acepta password, keyboard-interactive"
    )
  })

  test("is a plain refusal when the server offered a method and turned it down", () => {
    const plan = new SshAuthPlan(PASSWORD)
    plan.next(null)
    plan.next(["publickey", "keyboard-interactive"])
    plan.next(["publickey", "keyboard-interactive"])

    expect(plan.refusal(PLACE)).toBe(
      "El servidor 10.0.0.1:22 ha rechazado el inicio de sesión de root"
    )
  })

  test("is a plain refusal before the server said anything", () => {
    expect(new SshAuthPlan(PASSWORD).refusal(PLACE)).toBe(
      "El servidor 10.0.0.1:22 ha rechazado el inicio de sesión de root"
    )
  })
})
