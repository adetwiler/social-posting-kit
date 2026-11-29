// ics.mjs - build a calendar file (RFC 5545) that Google Calendar, Outlook and Apple Calendar import.
// Lines end in CRLF and long lines are folded, as the standard requires.
export const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
// RFC 5545: lines longer than 75 octets are folded with CRLF + space.
const fold = (line) => { const out = []; let s = line; while (Buffer.byteLength(s) > 75) { let n = 75; while (Buffer.byteLength(s.slice(0, n)) > 75) n--; out.push(s.slice(0, n)); s = ' ' + s.slice(n) } out.push(s); return out.join('\r\n') }

export function vevent({ uid, title, start, minutes = 15, alert = 15, notes = '', url = '' }) {
  const end = new Date(new Date(start).getTime() + minutes * 60e3)
  return ['BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(title)}`,
    ...(notes ? [`DESCRIPTION:${esc(notes)}`] : []), ...(url ? [`URL:${esc(url)}`] : []),
    ...(alert > 0 ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${alert}M`, 'END:VALARM'] : []), 'END:VEVENT']
}

export const ics = (events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//social-posting-kit//EN', 'CALSCALE:GREGORIAN', ...events.flat(), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
