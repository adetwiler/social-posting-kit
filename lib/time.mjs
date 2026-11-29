// time.mjs - turning "2026-12-01 15:00" into a real moment, in YOUR time zone (config.json
// timeZone), on any computer, whatever its own clock zone is set to.
import { config } from './config.mjs'

/** The UTC offset (ms) of `tz` at instant `date`. */
function offsetMs(tz, date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date).map((p) => [p.type, p.value]))
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second)
  return asUtc - Math.floor(date.getTime() / 1000) * 1000
}

/**
 * Parse a time a person typed. Accepts:
 *   2026-12-01T15:00:00-05:00   (has an offset: used as is)
 *   2026-12-01T20:00:00Z        (UTC)
 *   2026-12-01 15:00            (no offset: read in the time zone from config.json)
 *   now
 * Returns a Date, or throws with a plain reason.
 */
export function parseWhen(input, { tz = config().timeZone } = {}) {
  const s = String(input ?? '').trim()
  if (!s) throw new Error('No time given.')
  if (s.toLowerCase() === 'now') return new Date()
  const local = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (local) {
    const [, y, mo, d, h, mi, se] = local.map((v) => (v == null ? 0 : Number(v)))
    const guess = Date.UTC(y, mo - 1, d, h, mi, se)
    // two passes so a time next to a daylight-saving change still lands right
    let t = guess - offsetMs(tz, new Date(guess))
    t = guess - offsetMs(tz, new Date(t))
    return new Date(t)
  }
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) throw new Error(`Not a time I can read: "${s}". Use 2026-12-01 15:00 (your time zone) or 2026-12-01T15:00:00-05:00.`)
  return d
}

/** A short local label for printing. */
export function fmt(iso, { tz = config().timeZone } = {}) {
  if (!iso) return '(no time)'
  return new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
