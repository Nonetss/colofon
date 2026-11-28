export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("es-ES", {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

export function formatDateTime(
  iso: string | null,
  options?: { includeSeconds?: boolean; includeYear?: boolean }
): string {
  if (!iso) return "—"
  const config: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }
  if (options?.includeYear) {
    config.year = "numeric"
  }
  if (options?.includeSeconds) {
    config.second = "2-digit"
  }
  return new Date(iso).toLocaleString("es-ES", config)
}

export function formatTime(
  date: string,
  options?: { includeSeconds?: boolean }
): string {
  const second = options?.includeSeconds ? "2-digit" : undefined
  return new Date(date).toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    second,
  })
}

export function formatDuration(
  startedAt: string,
  finishedAt: string | null
): string {
  if (!finishedAt) return "—"
  return formatDurationMs(
    new Date(finishedAt).getTime() - new Date(startedAt).getTime()
  )
}

/** Same scale as `formatDuration` for a duration already in milliseconds. */
export function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.round(ms / 60_000)} min`
}

export function formatDayLabel(date: string): string {
  const d = new Date(date)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const compare = new Date(d)
  compare.setHours(0, 0, 0, 0)
  if (compare.getTime() === today.getTime()) return "Hoy"
  if (compare.getTime() === yesterday.getTime()) return "Ayer"
  const sameYear = compare.getFullYear() === today.getFullYear()
  const year = sameYear ? undefined : "numeric"
  return d.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year,
  })
}

/**
 * Relative day label for compact contexts (lists, notifications):
 * "Hoy" / "Ayer" / "Hace N días" within the last week, then `toLocaleDateString`
 * after that. Use this instead of `formatDayLabel` when weekday output isn't
 * wanted and "Hace N días" reads better than a long date.
 *
 * Returns "—" for invalid input so callers can render it directly.
 */
export function formatRelativeDay(date: string | Date): string {
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return "—"

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const compare = new Date(d)
  compare.setHours(0, 0, 0, 0)

  const dayMs = 86_400_000
  const days = Math.floor((today.getTime() - compare.getTime()) / dayMs)

  if (days <= 0) return "Hoy"
  if (days === 1) return "Ayer"
  if (days < 7) return `Hace ${days} días`
  return d.toLocaleDateString("es-ES")
}

export function formatDayHeader(day: string): string {
  return day.charAt(0).toUpperCase() + day.slice(1)
}

/**
 * Coarse recency bucket for grouping lists (history lists, etc.):
 * "Hoy" / "Esta semana" / "Este mes" / "Últimos 3 meses" / "Más de 3 meses".
 * Pair with a stable sort (e.g. by the same date, descending) so items
 * within a bucket stay ordered — this only labels, it doesn't sort.
 */
export function getDateBucketLabel(date: string | Date): string {
  const d = new Date(date)
  if (Number.isNaN(d.getTime())) return "Más de 3 meses"

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const compare = new Date(d)
  compare.setHours(0, 0, 0, 0)

  const dayMs = 86_400_000
  const days = Math.floor((today.getTime() - compare.getTime()) / dayMs)

  if (days <= 0) return "Hoy"
  if (days < 7) return "Esta semana"
  if (days < 30) return "Este mes"
  if (days < 90) return "Últimos 3 meses"
  return "Más de 3 meses"
}
