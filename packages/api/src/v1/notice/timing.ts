import { errors } from "#errors"

// When a notice applies and until when agents can receive it: an optional
// window (a maintenance from 18:00 to 19:00), whose end is the expiry, or
// otherwise a lifetime in hours from now.

const HOUR_MS = 60 * 60 * 1000

/** The longest a notice can stay deliverable. */
export const MAX_NOTICE_HOURS = 168

export type NoticeTiming = {
  startsAt: Date | null
  endsAt: Date | null
  expiresAt: Date
}

/**
 * The window and expiry of a notice sent at `now`. `BAD_REQUEST` when the
 * end isn't ahead or is beyond the longest lifetime, or the start isn't
 * before the end (or, without an end, before the expiry).
 */
export function noticeTiming(
  input: { startsAt?: string; endsAt?: string; expiresInHours: number },
  now: Date
): NoticeTiming {
  const startsAt = dateOrNull(input.startsAt)
  const endsAt = dateOrNull(input.endsAt)
  const expiresAt = expiryOf(endsAt, input.expiresInHours, now)
  if (endsAt !== null && endsAt.getTime() <= now.getTime()) {
    throw errors.BAD_REQUEST({ message: "El final del aviso ya ha pasado" })
  }
  if (
    endsAt !== null &&
    endsAt.getTime() - now.getTime() > MAX_NOTICE_HOURS * HOUR_MS
  ) {
    throw errors.BAD_REQUEST({
      message: `El final del aviso no puede estar a más de ${MAX_NOTICE_HOURS} horas`,
    })
  }
  if (startsAt !== null && startsAt.getTime() >= expiresAt.getTime()) {
    throw errors.BAD_REQUEST({
      message: "El inicio del aviso tiene que ser anterior a su final",
    })
  }
  return { startsAt, endsAt, expiresAt }
}

/** The window's end, or `hours` from now. */
function expiryOf(endsAt: Date | null, hours: number, now: Date): Date {
  if (endsAt !== null) return endsAt
  return new Date(now.getTime() + hours * HOUR_MS)
}

function dateOrNull(value: string | undefined): Date | null {
  if (value === undefined) return null
  return new Date(value)
}
