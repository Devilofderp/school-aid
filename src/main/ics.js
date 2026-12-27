// RFC 5545 calendar parsing, tuned for the feeds Moodle exports.

const WINDOWS_ZONES = {
  'eastern standard time': 'America/New_York', 'central standard time': 'America/Chicago',
  'mountain standard time': 'America/Denver', 'us mountain standard time': 'America/Phoenix',
  'pacific standard time': 'America/Los_Angeles', 'alaskan standard time': 'America/Anchorage',
  'hawaiian standard time': 'Pacific/Honolulu', 'atlantic standard time': 'America/Halifax',
  'gmt standard time': 'Europe/London', 'greenwich standard time': 'Atlantic/Reykjavik',
  'w. europe standard time': 'Europe/Berlin', 'romance standard time': 'Europe/Paris',
  'central europe standard time': 'Europe/Budapest', 'central european standard time': 'Europe/Warsaw',
  'e. europe standard time': 'Europe/Chisinau', 'gtb standard time': 'Europe/Bucharest',
  'fle standard time': 'Europe/Kiev', 'india standard time': 'Asia/Kolkata', 'china standard time': 'Asia/Shanghai',
  'singapore standard time': 'Asia/Singapore', 'tokyo standard time': 'Asia/Tokyo',
  'aus eastern standard time': 'Australia/Sydney', 'e. australia standard time': 'Australia/Brisbane',
  'new zealand standard time': 'Pacific/Auckland', utc: 'UTC',
};
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// Lines are folded by byte count, which can cut a multi-byte character in half, so bytes are
// joined first and decoded after.
export function unfold(input) {
  if (typeof input === 'string') return input.replace(/^\uFEFF/, '').replace(/\r\n?|\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const raw = Buffer.from(input).toString('latin1').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');
  return Buffer.from(raw, 'latin1').toString('utf8').replace(/^\uFEFF/, '').split('\n');
}

export function parseLine(raw) {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '"') quoted = !quoted;
    else if (raw[i] === ':' && !quoted) { colon = i; break; }
  }
  if (colon < 1) return null;
  const [name, ...rest] = raw.slice(0, colon).match(/(?:"[^"]*"|[^;])+/g) ?? [];
  if (!name) return null;
  const params = {};
  for (const p of rest) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: raw.slice(colon + 1) };
}

export const unescapeText = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
const splitList = (s) => (s.match(/(?:\\.|[^,\\])+/gs) ?? []).map((p) => unescapeText(p).trim()).filter(Boolean);

function zoneOffset(zone, utc) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(utc);
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - utc;
}

function wallToUtc(wall, zone) {
  let utc = wall - zoneOffset(zone, wall);
  const again = wall - zoneOffset(zone, utc);
  if (again !== utc) utc = again;
  return utc;
}

function knownZone(tzid) {
  const name = tzid.replace(/^\/+/, '').replace(/^(?:[^/]+\/)*?((?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)\/.+)$/, '$1');
  const mapped = WINDOWS_ZONES[name.toLowerCase()] ?? name;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: mapped });
    return mapped;
  } catch {
    return null;
  }
}

const parseOffset = (s) => {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(s ?? '');
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4] ?? 0)) * 1000 : null;
};

const wallTime = (value) => {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((n) => Number(n ?? 0));
  const ms = Date.UTC(y, mo - 1, d, h, mi, s);
  const check = new Date(ms);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return { ms, y, mo, d, dateOnly: m[4] === undefined, utc: Boolean(m[7]) };
};

// When a VTIMEZONE's name isn't one the system knows, its own rules decide the offset.
function onset(rule, year) {
  const start = wallTime(rule.start ?? '');
  if (!start) return null;
  const r = Object.fromEntries((rule.rrule ?? '').split(';').map((p) => p.split('=')));
  const day = /^(-?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(r.BYDAY ?? '');
  if (r.FREQ !== 'YEARLY' || !r.BYMONTH || !day) return start.y <= year ? start.ms : null;
  if (year < start.y) return null;
  const month = Number(r.BYMONTH) - 1;
  const nth = Number(day[1] ?? 1);
  const want = WEEKDAYS.indexOf(day[2]);
  let date;
  if (nth > 0) {
    const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
    date = 1 + ((want - first + 7) % 7) + (nth - 1) * 7;
  } else {
    const last = new Date(Date.UTC(year, month + 1, 0));
    date = last.getUTCDate() - ((last.getUTCDay() - want + 7) % 7) + (nth + 1) * 7;
  }
  return Date.UTC(year, month, date) + (start.ms % 86_400_000);
}

function customOffset(zone, wall) {
  const year = new Date(wall).getUTCFullYear();
  let best = null;
  for (const rule of zone) {
    for (const y of [year, year - 1]) {
      const at = onset(rule, y);
      if (at != null && at <= wall && (!best || at > best.at)) best = { at, offset: parseOffset(rule.to) };
    }
  }
  return best?.offset ?? parseOffset(zone[0]?.from) ?? 0;
}

function toTime(prop, zones, fallbackZone) {
  const t = wallTime(prop.value);
  if (!t) return null;
  if (t.dateOnly || prop.params.VALUE === 'DATE') {
    return { at: new Date(t.y, t.mo - 1, t.d, 23, 59).getTime(), allDay: true };
  }
  if (t.utc) return { at: t.ms, allDay: false };
  const tzid = prop.params.TZID ?? fallbackZone;
  if (tzid) {
    const zone = knownZone(tzid);
    if (zone) return { at: wallToUtc(t.ms, zone), allDay: false };
    if (zones.has(tzid)) return { at: t.ms - customOffset(zones.get(tzid), t.ms), allDay: false };
  }
  const d = new Date(t.ms);
  return { at: new Date(t.y, t.mo - 1, t.d, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime(), allDay: false };
}

export function parseCalendar(input) {
  const lines = unfold(input);
  if (!lines.some((l) => /^BEGIN:VCALENDAR\s*$/i.test(l))) throw new Error('This is not a calendar file.');
  const zones = new Map();
  const drafts = [];
  const stack = [];
  let zone = null;
  let rule = null;
  let event = null;
  let defaultZone;
  let name = '';

  for (const raw of lines) {
    const p = parseLine(raw);
    if (!p) continue;
    if (p.name === 'BEGIN') {
      const kind = p.value.trim().toUpperCase();
      stack.push(kind);
      if (kind === 'VTIMEZONE') zone = { id: '', rules: [] };
      else if (zone && (kind === 'STANDARD' || kind === 'DAYLIGHT')) rule = {};
      else if (kind === 'VEVENT') event = { categories: [] };
      continue;
    }
    if (p.name === 'END') {
      const kind = p.value.trim().toUpperCase();
      stack.pop();
      if (kind === 'VTIMEZONE' && zone) { zones.set(zone.id, zone.rules); zone = null; }
      else if (rule && (kind === 'STANDARD' || kind === 'DAYLIGHT')) { zone.rules.push(rule); rule = null; }
      else if (kind === 'VEVENT' && event) { drafts.push(event); event = null; }
      continue;
    }
    const here = stack.at(-1);
    if (rule) {
      if (p.name === 'DTSTART') rule.start = p.value;
      if (p.name === 'RRULE') rule.rrule = p.value;
      if (p.name === 'TZOFFSETTO') rule.to = p.value.trim();
      if (p.name === 'TZOFFSETFROM') rule.from = p.value.trim();
    } else if (here === 'VTIMEZONE') {
      if (p.name === 'TZID') zone.id = p.value.trim();
    } else if (here === 'VCALENDAR') {
      if (p.name === 'X-WR-TIMEZONE') defaultZone = p.value.trim();
      if (p.name === 'X-WR-CALNAME') name = unescapeText(p.value).trim();
    } else if (here === 'VEVENT') {
      if (p.name === 'UID') event.uid = p.value.trim();
      else if (p.name === 'SUMMARY') event.summary = unescapeText(p.value).trim();
      else if (p.name === 'DESCRIPTION') event.description = unescapeText(p.value).trim();
      else if (p.name === 'CATEGORIES') event.categories.push(...splitList(p.value));
      else if (p.name === 'DTSTART' || p.name === 'DUE') event.start ??= p;
      else if (p.name === 'URL') event.url = p.value.trim();
      else if (p.name === 'STATUS') event.status = p.value.trim().toUpperCase();
      else if (p.name === 'RRULE') event.repeats = true;
      else if (p.name === 'RECURRENCE-ID') event.recurrence = p.value.trim();
    }
  }

  const events = [];
  let skipped = 0;
  for (const e of drafts) {
    const when = e.start && toTime(e.start, zones, defaultZone);
    if (!when || !(e.summary || e.uid)) { skipped++; continue; }
    if (e.status === 'CANCELLED') continue;
    const base = e.uid || `${e.summary}|${e.start.value}`;
    events.push({
      uid: e.recurrence ? `${base}#${e.recurrence}` : base,
      summary: e.summary || 'Untitled event',
      description: e.description ?? '',
      categories: e.categories,
      url: /^https?:\/\//i.test(e.url ?? '') ? e.url : '',
      at: when.at,
      allDay: when.allDay,
      repeats: Boolean(e.repeats),
    });
  }
  return { name, events, skipped };
}
