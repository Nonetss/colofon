import { useLiveUpdates } from "@/features/app-shell/authenticated/hooks/use-live-updates"

/** Keeps the page's reads current with the user's live change stream. */
export function LiveUpdates() {
  useLiveUpdates()
  return null
}
