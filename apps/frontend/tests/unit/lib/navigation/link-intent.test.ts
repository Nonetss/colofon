import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test"
import { linkPathOf, watchLinkIntent } from "@/lib/navigation/link-intent"

function add(html: string): Element {
  document.body.innerHTML = html
  const target = document.querySelector("[data-target]")
  if (!target) throw new Error("no target")
  return target
}

// Other test files leave the address wherever they ended.
beforeEach(() => history.replaceState(null, "", "/"))

afterEach(() => {
  document.body.innerHTML = ""
})

describe("linkPathOf", () => {
  test("anything inside an internal link is its path, without the query", () => {
    const target = add(`<a href="/me/ssh?by=name"><b data-target>x</b></a>`)
    expect(linkPathOf(target)).toBe("/me/ssh")
  })

  test.each([
    `<a href="https://example.com/me" data-target>x</a>`,
    `<a href="/me" target="_blank" data-target>x</a>`,
    `<a href="/me" download data-target>x</a>`,
    `<a href="/?tab=1" data-target>x</a>`,
    `<a data-target>x</a>`,
    `<button data-target>x</button>`,
  ])("%p leads nowhere to prepare", (html) => {
    expect(linkPathOf(add(html))).toBeNull()
  })
})

describe("watchLinkIntent", () => {
  let paths: string[] = []
  let stop = () => {}

  function dispatch(target: EventTarget, type: string) {
    target.dispatchEvent(new Event(type, { bubbles: true }))
  }

  beforeEach(() => {
    jest.useFakeTimers()
    paths = []
    stop = watchLinkIntent((path) => paths.push(path))
  })

  afterEach(() => {
    stop()
    jest.useRealTimers()
  })

  test.each(["pointerover", "focusin"])("%p counts after a rest", (type) => {
    dispatch(add(`<a href="/me/apis" data-target>x</a>`), type)
    jest.advanceTimersByTime(79)
    expect(paths).toEqual([])
    jest.advanceTimersByTime(1)
    expect(paths).toEqual(["/me/apis"])
  })

  test("a link the pointer only crosses does not count", () => {
    dispatch(add(`<a href="/me/apis" data-target>x</a>`), "pointerover")
    jest.advanceTimersByTime(40)
    dispatch(document.body, "pointerover")
    jest.advanceTimersByTime(200)
    expect(paths).toEqual([])
  })

  test("moving inside the same link counts once and does not start again", () => {
    const target = add(`<a href="/me/apis"><b data-target>x</b><i>y</i></a>`)
    dispatch(target, "pointerover")
    jest.advanceTimersByTime(60)
    dispatch(target.nextElementSibling ?? document, "pointerover")
    jest.advanceTimersByTime(20)
    expect(paths).toEqual(["/me/apis"])
  })

  test("pressing counts at once, and only once", () => {
    const target = add(`<a href="/me/apis" data-target>x</a>`)
    dispatch(target, "pointerover")
    dispatch(target, "pointerdown")
    expect(paths).toEqual(["/me/apis"])
    jest.advanceTimersByTime(200)
    expect(paths).toEqual(["/me/apis"])
  })

  test("once stopped, a pending rest is forgotten", () => {
    dispatch(add(`<a href="/me/apis" data-target>x</a>`), "pointerover")
    stop()
    jest.advanceTimersByTime(200)
    expect(paths).toEqual([])
  })
})
