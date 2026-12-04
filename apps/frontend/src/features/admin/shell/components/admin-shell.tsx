import type { User } from "better-auth"
import type { ReactNode } from "react"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AdminSidebar } from "@/features/admin/shell/components/admin-sidebar"
import { useLinkPrefetch } from "@/features/app-shell/prefetch"

interface AdminShellProps {
  nameApp: string
  currentPath: string
  user: User
  defaultOpen?: boolean
  children: ReactNode
}

export function AdminShell({
  nameApp,
  currentPath,
  user,
  defaultOpen = true,
  children,
}: AdminShellProps) {
  useLinkPrefetch()
  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AdminSidebar nameApp={nameApp} currentPath={currentPath} user={user} />
      {/* `overflow-clip`, not `hidden`: a hidden box still scrolls when focus
          or scrollIntoView reaches something inside it, which slid the page
          up under its header. The page's tables and panels scroll inside
          their own boxes, so the content keeps clear of the phone's fixed
          "Filtros" bar (`--list-action-bar-offset`, 0 without one) rather
          than running under it: the page's own bottom padding (1.5rem)
          plus this leaves 0.75rem above the bar. `min-w-0` because a
          clipped box isn't a scroll container: without it the flex row
          sizes the inset to its widest content (a long code line) and
          pushes the page past the viewport. */}
      {/* Not `SidebarInset`, which is a `<main>`: each admin page renders its
          own through `PageShell`. */}
      <div
        data-slot="sidebar-inset"
        className="relative flex h-dvh w-full min-w-0 flex-1 flex-col overflow-clip bg-background"
      >
        <header className="flex h-14 shrink-0 items-center gap-2 border-border/40 border-b px-4">
          <SidebarTrigger />
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-clip p-4 pb-[max(1rem,calc(var(--list-action-bar-offset)-0.75rem+env(safe-area-inset-bottom)))]">
          {children}
        </div>
      </div>
    </SidebarProvider>
  )
}
