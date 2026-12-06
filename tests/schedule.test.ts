import test from "node:test";
import assert from "node:assert/strict";
import {
  describeSchedule,
  nextRuns,
  parseSchedule,
  toCronExpression,
  type ScheduleSpec,
} from "../src/core/schedule.js";

function spec(overrides: Partial<ScheduleSpec> = {}): ScheduleSpec {
  return {
    frequency: "daily",
    time: "09:00",
    weekdays: [],
    timezone: "UTC",
    ...overrides,
  };
}

function iso(dates: Date[]): string[] {
  return dates.map((date) => date.toISOString());
}

test("an absent schedule defaults to manual and returns no runs", () => {
  const fromUndefined = parseSchedule(undefined);
  const fromNull = parseSchedule(null);

  assert.deepEqual(fromUndefined, {
    frequency: "manual",
    time: "09:00",
    weekdays: [],
    timezone: "UTC",
  });
  assert.deepEqual(fromNull, fromUndefined);
  assert.deepEqual(nextRuns(fromUndefined, new Date("2026-01-01T00:00:00Z")), []);
  assert.deepEqual(nextRuns(fromUndefined, new Date("2026-01-01T00:00:00Z"), 5), []);
  assert.equal(toCronExpression(fromUndefined), null);
  assert.match(describeSchedule(fromUndefined), /^Manual/);
});

test("rejects invalid shapes, frequencies and unknown keys", () => {
  for (const value of [42, "daily", [], ["daily"], {}, true]) {
    assert.throws(() => parseSchedule(value), TypeError);
  }
  assert.throws(() => parseSchedule({}), /frequency/);
  assert.throws(() => parseSchedule({ frequency: "hourly" }), /frequency/);
  assert.throws(() => parseSchedule({ frequency: "DAILY" }), /frequency/);
  assert.throws(() => parseSchedule(new Date()), /object/);
  assert.throws(
    () => parseSchedule({ ...spec(), weekdays: [], enabled: true }),
    /unknown key "enabled"/,
  );
});

test("rejects an invalid HH:mm time", () => {
  for (const time of ["9:00", "09:0", "24:00", "23:60", "0900", "09:00:00", " 09:00", 900]) {
    assert.throws(() => parseSchedule(spec({ time: time as unknown as string })), /schedule\.time/, String(time));
  }
  // Invalid values are rejected even when the schedule is manual.
  assert.throws(() => parseSchedule({ frequency: "manual", time: "9:00" }), /schedule\.time/);
  // Daily/weekly must state a time rather than silently defaulting.
  assert.throws(() => parseSchedule({ frequency: "daily", timezone: "UTC" }), /required/);
});

test("rejects invalid weekdays", () => {
  for (const weekdays of [[0], [8], [1.5], ["1"], [null], [1, 1], [3, 8]]) {
    assert.throws(
      () => parseSchedule(spec({ frequency: "weekly", weekdays: weekdays as unknown as number[] })),
      /weekdays/,
      JSON.stringify(weekdays),
    );
  }
  assert.throws(
    () => parseSchedule(spec({ frequency: "weekly", weekdays: [] })),
    /must not be empty/,
  );
  assert.throws(() => parseSchedule(spec({ frequency: "daily", weekdays: [1] })), /must be empty/);
  assert.throws(() => parseSchedule({ frequency: "manual", weekdays: [1] }), /must be empty/);
  // Weekdays are sorted ascending and the input object is left untouched.
  const input = { frequency: "weekly", time: "09:00", weekdays: [5, 1, 3], timezone: "UTC" };
  assert.deepEqual(parseSchedule(input).weekdays, [1, 3, 5]);
  assert.deepEqual(input.weekdays, [5, 1, 3]);
});

test("rejects unsafe or empty time zones", () => {
  for (const timezone of ["", "   ", "+02:00", "-05:00", "CET", "GMT", "../../etc/passwd", "Europe\\Berlin", 42]) {
    assert.throws(
      () => parseSchedule(spec({ timezone: timezone as unknown as string })),
      /timezone|time zone/,
      JSON.stringify(timezone),
    );
  }
  assert.equal(parseSchedule(spec({ timezone: "Europe/Berlin" })).timezone, "Europe/Berlin");
  // Surrounding whitespace is trimmed rather than treated as a different zone.
  assert.equal(parseSchedule(spec({ timezone: " Europe/Berlin " })).timezone, "Europe/Berlin");
  assert.equal(parseSchedule(spec({ timezone: "utc" })).timezone, "UTC");
  assert.equal(parseSchedule(spec({ timezone: "UTC" })).timezone, "UTC");
  // Daily/weekly require an explicit zone.
  assert.throws(() => parseSchedule({ frequency: "daily", time: "09:00" }), /required/);
});

test("daily next runs are deterministic, ordered and strictly after from", () => {
  const daily = spec({ time: "09:00", timezone: "UTC" });
  const from = new Date("2026-01-01T07:00:00Z");
  const first = nextRuns(daily, from);
  const second = nextRuns(daily, from);

  assert.equal(first.length, 3);
  assert.deepEqual(iso(first), [
    "2026-01-01T09:00:00.000Z",
    "2026-01-02T09:00:00.000Z",
    "2026-01-03T09:00:00.000Z",
  ]);
  assert.deepEqual(iso(second), iso(first));

  // A time already passed today moves to tomorrow; an exact hit is not repeated.
  assert.deepEqual(iso(nextRuns(daily, new Date("2026-01-01T10:00:00Z"), 2)), [
    "2026-01-02T09:00:00.000Z",
    "2026-01-03T09:00:00.000Z",
  ]);
  assert.deepEqual(iso(nextRuns(daily, new Date("2026-01-01T09:00:00Z"), 2)), [
    "2026-01-02T09:00:00.000Z",
    "2026-01-03T09:00:00.000Z",
  ]);

  const snapshot = JSON.stringify(daily);
  nextRuns(daily, from);
  assert.equal(JSON.stringify(daily), snapshot);
});

test("daily runs follow the zone across the spring DST change", () => {
  const daily = spec({ time: "09:00", timezone: "Europe/Berlin" });
  const runs = nextRuns(daily, new Date("2026-03-26T12:00:00Z"), 4);
  // 09:00 CET = 08:00Z before 2026-03-29; 09:00 CEST = 07:00Z after.
  assert.deepEqual(iso(runs), [
    "2026-03-27T08:00:00.000Z",
    "2026-03-28T08:00:00.000Z",
    "2026-03-29T07:00:00.000Z",
    "2026-03-30T07:00:00.000Z",
  ]);
});

test("weekly only selects the listed ISO weekdays (Monday=1 ... Sunday=7)", () => {
  const monWed = spec({ frequency: "weekly", weekdays: [1, 3], timezone: "Europe/Berlin" });
  // 2026-01-04 is a Sunday; 09:00 CET = 08:00Z in January.
  assert.deepEqual(iso(nextRuns(monWed, new Date("2026-01-04T00:00:00Z"), 3)), [
    "2026-01-05T08:00:00.000Z",
    "2026-01-07T08:00:00.000Z",
    "2026-01-12T08:00:00.000Z",
  ]);

  const sundayOnly = spec({ frequency: "weekly", weekdays: [7], timezone: "Europe/Berlin" });
  assert.deepEqual(iso(nextRuns(sundayOnly, new Date("2026-01-05T00:00:00Z"), 2)), [
    "2026-01-11T08:00:00.000Z",
    "2026-01-18T08:00:00.000Z",
  ]);
});

test("cron expressions describe the schedule and are null for manual", () => {
  assert.equal(toCronExpression(parseSchedule(undefined)), null);
  assert.equal(toCronExpression(spec({ time: "09:00" })), "0 9 * * *");
  assert.equal(toCronExpression(spec({ time: "18:45" })), "45 18 * * *");
  assert.equal(
    toCronExpression(spec({ frequency: "weekly", weekdays: [1, 3, 5] })),
    "0 9 * * 1,3,5",
  );
  // Cron weekdays are 0-based with Sunday = 0, sorted ascending.
  assert.equal(toCronExpression(spec({ frequency: "weekly", weekdays: [7] })), "0 9 * * 0");
  assert.equal(toCronExpression(spec({ frequency: "weekly", weekdays: [1, 7] })), "0 9 * * 0,1");
});

test("describes schedules in English", () => {
  assert.equal(describeSchedule(parseSchedule(undefined)), "Manual (run only when you ask).");
  assert.equal(describeSchedule(spec({ time: "09:00", timezone: "Europe/Berlin" })), "Every day at 09:00 (Europe/Berlin).");
  assert.equal(
    describeSchedule(spec({ frequency: "weekly", weekdays: [5], timezone: "Europe/Berlin" })),
    "Every Friday at 09:00 (Europe/Berlin).",
  );
  assert.equal(
    describeSchedule(spec({ frequency: "weekly", weekdays: [5, 1, 3], timezone: "UTC" })),
    "Every Monday, Wednesday and Friday at 09:00 (UTC).",
  );
  assert.equal(
    describeSchedule(spec({ frequency: "weekly", weekdays: [1, 2, 3, 4, 5, 6, 7], timezone: "UTC" })),
    "Every day at 09:00 (UTC).",
  );
  // Manual ignores time in prose but still validates it.
  assert.match(describeSchedule(parseSchedule({ frequency: "manual", time: "18:45" })), /^Manual/);
});

test("rejects invalid from dates and counts", () => {
  const daily = spec();
  assert.throws(() => nextRuns(daily, new Date("not a date")), /valid Date/);
  assert.throws(() => nextRuns(daily, "2026-01-01" as unknown as Date), /valid Date/);
  assert.throws(() => nextRuns(daily, new Date("2026-01-01T00:00:00Z"), 0), /between 1/);
  assert.throws(() => nextRuns(daily, new Date("2026-01-01T00:00:00Z"), 1.5), /between 1/);
  assert.throws(() => nextRuns(daily, new Date("2026-01-01T00:00:00Z"), 501), /between 1/);
  // Manual stays empty without demanding a count.
  assert.deepEqual(nextRuns(parseSchedule(undefined), new Date("2026-01-01T00:00:00Z"), 0), []);
});

test("other named IANA zones work through Intl", () => {
  const newYork = spec({ time: "09:00", timezone: "America/New_York" });
  // 09:00 EST = 14:00Z, 09:00 EDT = 13:00Z; DST starts 2026-03-08.
  assert.deepEqual(iso(nextRuns(newYork, new Date("2026-03-07T00:00:00Z"), 3)), [
    "2026-03-07T14:00:00.000Z",
    "2026-03-08T13:00:00.000Z",
    "2026-03-09T13:00:00.000Z",
  ]);
});

test("DST gap and overlap use the documented policy", () => {
  // 2026-03-29 02:30 does not exist in Berlin: run shifts forward to 03:30 CEST.
  const spring = spec({ time: "02:30", timezone: "Europe/Berlin" });
  assert.deepEqual(iso(nextRuns(spring, new Date("2026-03-28T12:00:00Z"), 2)), [
    "2026-03-29T01:30:00.000Z",
    "2026-03-30T00:30:00.000Z",
  ]);

  // 2026-10-25 02:30 happens twice in Berlin: the earlier (CEST) instant wins.
  const autumn = spec({ time: "02:30", timezone: "Europe/Berlin" });
  assert.deepEqual(iso(nextRuns(autumn, new Date("2026-10-24T12:00:00Z"), 2)), [
    "2026-10-25T00:30:00.000Z",
    "2026-10-26T01:30:00.000Z",
  ]);
});
