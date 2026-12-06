/**
 * Pure, local-first schedule model.
 *
 * This module only describes *when* a run should happen. It never installs
 * cron/launchd jobs, spawns processes, touches the filesystem, or reads the
 * clock. `nextRuns` derives everything from the `from` argument you pass in,
 * so the module is deterministic and safe to use from onboarding, the UI and
 * tests alike.
 *
 * Defaults: a schedule that is absent (`undefined`/`null`) is `manual`, which
 * means "run only when the user asks". Scheduling is opt-in.
 *
 * Time zones
 * ----------
 * A supplied time zone must be a named IANA zone (`UTC` or `Region/City`,
 * e.g. `Europe/Berlin`). Raw UTC offsets (`+02:00`) and abbreviations (`CET`)
 * are rejected: ICU accepts them but resolves them surprisingly (for example
 * `CET` becomes `Europe/Brussels`), so they would hide mistakes in user input.
 *
 * The implementation uses `Intl.DateTimeFormat` to map wall-clock time in the
 * requested zone to an instant, so any zone known to the runtime's ICU data
 * works without a dependency. It does not maintain its own offset table. This
 * has two practical limits, both covered by tests:
 *
 * - The runtime must ship full ICU data (official Node builds do). If a zone
 *   is unknown, `parseSchedule` rejects it instead of silently falling back to
 *   UTC.
 * - Ambiguous and nonexistent wall times follow documented DST policy:
 *   when a local time occurs twice (fall back), the earlier instant is used;
 *   when a local time does not exist (spring forward), the first resolvable
 *   instant at or after it is used, which shifts the run forward by the DST
 *   gap (02:30 becomes 03:30). The timestamps stay strictly increasing.
 *
 * UTC and Europe/Berlin are exercised explicitly; other IANA zones are
 * exercised by the general code path and validated at parse time.
 */

export type ScheduleFrequency = "manual" | "daily" | "weekly";

export interface ScheduleSpec {
  frequency: ScheduleFrequency;
  /** Local wall-clock time in 24-hour `HH:mm` form. */
  time: string;
  /** ISO weekdays, 1 = Monday ... 7 = Sunday. Empty for manual/daily. */
  weekdays: number[];
  /** Named IANA time zone, e.g. `UTC` or `Europe/Berlin`. */
  timezone: string;
}

const DEFAULT_TIME = "09:00";
const DEFAULT_TIMEZONE = "UTC";
const MAX_COUNT = 500;
const TIMEZONE_MAX_LENGTH = 64;

const ALLOWED_KEYS: ReadonlySet<string> = new Set(["frequency", "time", "weekdays", "timezone"]);

const WEEKDAY_NAMES: readonly string[] = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** A named zone or `UTC`; deliberately excludes offsets and abbreviations. */
const TIMEZONE_PATTERN = /^(?:UTC|[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/i;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

interface CivilDate {
  year: number;
  /** 1-12. */
  month: number;
  /** 1-31. */
  day: number;
}

interface LocalParts extends CivilDate {
  hour: number;
  minute: number;
  second: number;
}

function defaultManualSchedule(): ScheduleSpec {
  return { frequency: "manual", time: DEFAULT_TIME, weekdays: [], timezone: DEFAULT_TIMEZONE };
}

function isFrequency(value: unknown): value is ScheduleFrequency {
  return value === "manual" || value === "daily" || value === "weekly";
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function describeValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "object" && value !== null) return Object.prototype.toString.call(value);
  return String(value);
}

const FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  const cached = FORMATTER_CACHE.get(timezone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  FORMATTER_CACHE.set(timezone, formatter);
  return formatter;
}

function readLocalParts(timezone: string, instantMs: number): LocalParts {
  const values = new Map<string, string>();
  for (const part of formatterFor(timezone).formatToParts(new Date(instantMs))) {
    if (part.type !== "literal") values.set(part.type, part.value);
  }
  const read = (name: string): number => {
    const raw = values.get(name);
    if (raw === undefined) {
      throw new Error(`Intl.DateTimeFormat returned no ${name} for time zone ${timezone}`);
    }
    return Number(raw);
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    // Some ICU/engine combinations report midnight as 24 even with h23.
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

/** Offset of `timezone` at `instantMs`, in milliseconds east of UTC. */
function zoneOffsetMs(timezone: string, instantMs: number): number {
  const parts = readLocalParts(timezone, instantMs);
  const wallMs = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return wallMs - Math.floor(instantMs / 1000) * 1000;
}

function isExactWallTime(
  timezone: string,
  instantMs: number,
  date: CivilDate,
  hour: number,
  minute: number,
): boolean {
  const parts = readLocalParts(timezone, instantMs);
  return (
    parts.year === date.year &&
    parts.month === date.month &&
    parts.day === date.day &&
    parts.hour === hour &&
    parts.minute === minute
  );
}

/**
 * Maps a local wall-clock time to the first instant that shows it.
 *
 * Candidate instants are derived from the offsets observed around the target
 * date. That covers both DST transitions without assuming a global offset
 * table. When the wall time does not exist (spring-forward gap), the earliest
 * candidate at or after the requested wall time is returned.
 */
function resolveWallTime(timezone: string, date: CivilDate, hour: number, minute: number): Date {
  const targetWallMs = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  const offsets = new Set<number>();
  for (const shiftMs of [-36, 0, 36].map((hours) => hours * 3_600_000)) {
    offsets.add(zoneOffsetMs(timezone, targetWallMs + shiftMs));
  }
  const candidates = [...offsets].map((offsetMs) => targetWallMs - offsetMs);

  let earliestExact: number | null = null;
  for (const candidate of candidates) {
    if (!isExactWallTime(timezone, candidate, date, hour, minute)) continue;
    if (earliestExact === null || candidate < earliestExact) earliestExact = candidate;
  }
  // Normal case, including the earlier occurrence of an ambiguous time.
  if (earliestExact !== null) return new Date(earliestExact);

  // Nonexistent wall time: take the first candidate at or after it.
  let gapInstant: number | null = null;
  let gapWallMs = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const parts = readLocalParts(timezone, candidate);
    const wallMs = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    if (wallMs < targetWallMs) continue;
    if (wallMs < gapWallMs || (wallMs === gapWallMs && gapInstant !== null && candidate < gapInstant)) {
      gapWallMs = wallMs;
      gapInstant = candidate;
    }
  }
  if (gapInstant === null) {
    throw new Error(
      `could not resolve ${date.year}-${date.month}-${date.day} ${hour}:${minute} in ${timezone}`,
    );
  }
  return new Date(gapInstant);
}

function addCivilDays(date: CivilDate, days: number): CivilDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day) + days * 86_400_000);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

/** ISO weekday, 1 = Monday ... 7 = Sunday. */
function weekdayOf(date: CivilDate): number {
  const day = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  return day === 0 ? 7 : day;
}

function joinEnglish(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function parseTime(value: unknown, frequency: ScheduleFrequency): string {
  if (value === undefined) {
    if (frequency === "manual") return DEFAULT_TIME;
    throw new TypeError(`schedule.time is required for a ${frequency} schedule`);
  }
  if (typeof value !== "string") {
    throw new TypeError(`schedule.time must be a 24-hour HH:mm string (got ${describeValue(value)})`);
  }
  if (!TIME_PATTERN.test(value)) {
    throw new TypeError(`schedule.time must be a valid 24-hour HH:mm time (got ${describeValue(value)})`);
  }
  return value;
}

function parseWeekdays(value: unknown, frequency: ScheduleFrequency): number[] {
  if (value === undefined) {
    if (frequency === "weekly") {
      throw new TypeError("schedule.weekdays is required for a weekly schedule");
    }
    return [];
  }
  if (!Array.isArray(value)) {
    throw new TypeError(
      "schedule.weekdays must be an array of ISO weekdays (1 = Monday ... 7 = Sunday)",
    );
  }
  const seen = new Set<number>();
  for (const entry of value) {
    if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 1 || entry > 7) {
      throw new TypeError(`schedule.weekdays must contain integers 1..7 (got ${describeValue(entry)})`);
    }
    if (seen.has(entry)) {
      throw new TypeError(`schedule.weekdays contains ${entry} more than once`);
    }
    seen.add(entry);
  }
  const weekdays = [...seen].sort((left, right) => left - right);
  if (frequency === "weekly" && weekdays.length === 0) {
    throw new TypeError("schedule.weekdays must not be empty for a weekly schedule");
  }
  if (frequency !== "weekly" && weekdays.length > 0) {
    throw new TypeError(`schedule.weekdays must be empty for a ${frequency} schedule`);
  }
  return weekdays;
}

function parseTimezone(value: unknown, frequency: ScheduleFrequency): string {
  if (value === undefined) {
    if (frequency === "manual") return DEFAULT_TIMEZONE;
    throw new TypeError(`schedule.timezone is required for a ${frequency} schedule`);
  }
  if (typeof value !== "string") {
    throw new TypeError(`schedule.timezone must be a named IANA time zone (got ${describeValue(value)})`);
  }
  const timezone = value.trim();
  if (timezone.length === 0) {
    throw new TypeError("schedule.timezone must not be empty");
  }
  if (timezone.length > TIMEZONE_MAX_LENGTH) {
    throw new TypeError("schedule.timezone is too long to be a real time zone name");
  }
  if (
    timezone.includes("..") ||
    timezone.includes("\\") ||
    timezone.includes("\0") ||
    !TIMEZONE_PATTERN.test(timezone)
  ) {
    throw new TypeError(
      `schedule.timezone must be a named IANA time zone such as UTC or Europe/Berlin (got ${describeValue(value)})`,
    );
  }
  let resolved: string;
  try {
    resolved = formatterFor(timezone).resolvedOptions().timeZone;
  } catch {
    throw new TypeError(`schedule.timezone is not supported by this runtime (got ${describeValue(value)})`);
  }
  return resolved || timezone;
}

/**
 * Validates and normalises a schedule value.
 *
 * `undefined` and `null` mean "not configured" and yield the manual default.
 * Any other value must be a plain object with a `frequency`; unknown keys are
 * rejected so typos cannot be silently ignored. Daily and weekly schedules
 * must state `time` and `timezone` explicitly. Manual schedules may omit them
 * but, when present, the fields are still validated.
 *
 * Weekdays are sorted ascending and duplicates are rejected. Weekly requires
 * at least one weekday; manual and daily require an empty weekday list.
 */
export function parseSchedule(value: unknown): ScheduleSpec {
  if (value === undefined || value === null) return defaultManualSchedule();
  if (!isPlainObject(value)) {
    throw new TypeError("schedule must be an object with a frequency, time, weekdays and timezone");
  }
  for (const key of Object.keys(value)) {
    if (!ALLOWED_KEYS.has(key)) {
      throw new TypeError(`schedule has unknown key ${JSON.stringify(key)}`);
    }
  }
  if (!isFrequency(value.frequency)) {
    throw new TypeError(
      `schedule.frequency must be one of manual, daily, weekly (got ${describeValue(value.frequency)})`,
    );
  }
  const frequency = value.frequency;
  return {
    frequency,
    time: parseTime(value.time, frequency),
    weekdays: parseWeekdays(value.weekdays, frequency),
    timezone: parseTimezone(value.timezone, frequency),
  };
}

/** English, user-facing description, e.g. `Every Monday at 09:00 (Europe/Berlin).` */
export function describeSchedule(spec: ScheduleSpec): string {
  const safe = parseSchedule(spec);
  if (safe.frequency === "manual") {
    return "Manual (run only when you ask).";
  }
  const at = `${safe.time} (${safe.timezone})`;
  if (safe.frequency === "daily" || safe.weekdays.length === 7) {
    return `Every day at ${at}.`;
  }
  const names = safe.weekdays.map((weekday) => WEEKDAY_NAMES[weekday] ?? String(weekday));
  return `Every ${joinEnglish(names)} at ${at}.`;
}

/**
 * Next `count` run instants strictly after `from`.
 *
 * Manual schedules always return an empty array. Daily/weekly schedules return
 * `count` (default 3) strictly increasing dates. The computation is pure: it
 * reads no global clock and mutates neither the spec nor `from`.
 */
export function nextRuns(spec: ScheduleSpec, from: Date, count = 3): Date[] {
  const safe = parseSchedule(spec);
  if (!(from instanceof Date) || Number.isNaN(from.getTime())) {
    throw new TypeError("from must be a valid Date");
  }
  if (safe.frequency === "manual") return [];
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new RangeError(`count must be an integer between 1 and ${MAX_COUNT}`);
  }

  const fromMs = from.getTime();
  const [hour, minute] = safe.time.split(":").map(Number);
  const start = readLocalParts(safe.timezone, fromMs);
  // Enough local days to find `count` occurrences: every day for daily, at
  // most one match per week for weekly. Extra days cover DST dedupe.
  const maxDayOffset = safe.frequency === "daily" ? count + 2 : count * 7 + 8;
  const runs: Date[] = [];
  let previousMs = Number.NEGATIVE_INFINITY;

  for (let dayOffset = 0; dayOffset <= maxDayOffset && runs.length < count; dayOffset += 1) {
    const date = addCivilDays({ year: start.year, month: start.month, day: start.day }, dayOffset);
    if (safe.frequency === "weekly" && !safe.weekdays.includes(weekdayOf(date))) continue;
    const run = resolveWallTime(safe.timezone, date, hour, minute);
    const runMs = run.getTime();
    if (runMs <= fromMs || runMs <= previousMs) continue;
    runs.push(run);
    previousMs = runMs;
  }

  if (runs.length < count) {
    throw new Error(`could not compute ${count} next runs for the ${safe.frequency} schedule`);
  }
  return runs;
}

/**
 * Five-field cron expression for the schedule, or `null` for manual.
 *
 * Cron day-of-week uses 0 = Sunday (standard Vixie cron), so ISO Sunday 7 is
 * emitted as 0. Cron expressions carry no time zone: callers that eventually
 * install a job must run it with `TZ` set to `spec.timezone`. This function
 * only produces the string; it never installs anything.
 */
export function toCronExpression(spec: ScheduleSpec): string | null {
  const safe = parseSchedule(spec);
  if (safe.frequency === "manual") return null;
  const [hour, minute] = safe.time.split(":").map(Number);
  const prefix = `${minute} ${hour}`;
  if (safe.frequency === "daily") return `${prefix} * * *`;
  const cronDays = [...new Set(safe.weekdays.map((weekday) => (weekday === 7 ? 0 : weekday)))].sort(
    (left, right) => left - right,
  );
  return `${prefix} * * ${cronDays.join(",")}`;
}
