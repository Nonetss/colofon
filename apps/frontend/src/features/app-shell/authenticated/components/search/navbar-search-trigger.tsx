import { textVariants } from "@/components/shared/brand/typography"
import { Hint } from "@/components/shared/feedback/hint"
import { NavbarAction } from "@/components/shared/navigation/navbar-action"
import { Kbd } from "@/components/ui/kbd"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const SearchIcon = getIcon("views", "search")

const SEARCH_LABEL = "Buscar en la documentación"

/** `⌘K` on Apple platforms, `Ctrl K` elsewhere. The navbar is client-only. */
function hasPlatform(value: unknown): value is { platform: string } {
  if (typeof value !== "object" || value === null) return false
  return "platform" in value && typeof value.platform === "string"
}

function platformName(): string {
  if (typeof navigator === "undefined") return ""
  if ("userAgentData" in navigator && hasPlatform(navigator.userAgentData)) {
    return navigator.userAgentData.platform
  }
  return navigator.platform
}

function shortcutLabel() {
  const platform = platformName()
  if (/mac|iphone|ipad/i.test(platform)) return "⌘K"
  return "Ctrl K"
}

export interface NavbarSearchTriggerProps {
  /** `field` reads as a search box (desktop); `icon` is a square action. */
  variant: "field" | "icon"
  onOpen: () => void
}

/** Opens the navbar surface search (`SurfaceSearchDialog`). */
export function NavbarSearchTrigger({
  variant,
  onOpen,
}: NavbarSearchTriggerProps) {
  if (variant === "icon") {
    return (
      <Hint label={SEARCH_LABEL} side="bottom">
        <NavbarAction aria-label={SEARCH_LABEL} onClick={onOpen}>
          <SearchIcon className="size-4 shrink-0" aria-hidden />
        </NavbarAction>
      </Hint>
    )
  }

  return (
    <button
      type="button"
      aria-label={SEARCH_LABEL}
      aria-keyshortcuts="Meta+K Control+K"
      onClick={onOpen}
      className="inline-flex h-9 w-52 shrink-0 items-center gap-2 rounded-lg border border-border bg-background/60 px-2.5 text-muted-foreground outline-none transition-colors hover:border-primary/30 hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground"
    >
      <SearchIcon className="size-4 shrink-0" aria-hidden />
      <span
        className={cn(textVariants({ role: "compact" }), "flex-1 text-left")}
      >
        Buscar…
      </span>
      <Kbd>{shortcutLabel()}</Kbd>
    </button>
  )
}
