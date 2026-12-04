/** How long the pointer or the focus rests on a link before it counts. */
const REST_MS = 80

/** The path of the internal link `target` is in; null when it leads elsewhere. */
export function linkPathOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  const link = target.closest("a[href]")
  if (!(link instanceof HTMLAnchorElement)) return null
  if (link.target === "_blank" || link.hasAttribute("download")) return null
  const url = new URL(link.href, location.href)
  if (url.origin !== location.origin) return null
  if (url.pathname === location.pathname) return null
  return url.pathname
}

/**
 * Tells the path of each internal link someone is about to follow: at once
 * when they press it, and after a short rest when they point at it or focus
 * it, so crossing a menu doesn't count. Returns how to stop.
 */
export function watchLinkIntent(onIntent: (path: string) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let resting: string | null = null

  const forget = () => {
    clearTimeout(timer)
    resting = null
  }
  const rest = (event: Event) => {
    const path = linkPathOf(event.target)
    if (path === resting) return
    forget()
    if (path === null) return
    resting = path
    timer = setTimeout(() => onIntent(path), REST_MS)
  }
  const press = (event: Event) => {
    const path = linkPathOf(event.target)
    if (path === null) return
    clearTimeout(timer)
    onIntent(path)
  }

  document.addEventListener("pointerover", rest, { passive: true })
  document.addEventListener("focusin", rest, { passive: true })
  document.addEventListener("pointerdown", press, { passive: true })
  return () => {
    forget()
    document.removeEventListener("pointerover", rest)
    document.removeEventListener("focusin", rest)
    document.removeEventListener("pointerdown", press)
  }
}
