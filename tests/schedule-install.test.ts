import test from "node:test";
import assert from "node:assert/strict";
import { buildLaunchAgentPlist, launchAgentPath } from "../src/core/schedule-install.js";
import { parseSchedule } from "../src/core/schedule.js";

const spec = parseSchedule({
  frequency: "weekly",
  time: "09:15",
  weekdays: [1, 4],
  timezone: "Europe/Berlin",
});

test("LaunchAgent plist carries label, command, timezone and weekdays", () => {
  const plist = buildLaunchAgentPlist({
    spec,
    command: "npm run --silent daily",
    workingDirectory: "/tmp/buy-scout",
    label: "com.example.buy-scout",
  });
  assert.match(plist, /<string>com\.example\.buy-scout<\/string>/);
  assert.match(plist, /<string>npm run --silent daily<\/string>/);
  assert.match(plist, /<string>Europe\/Berlin<\/string>/);
  assert.match(plist, /<key>Weekday<\/key><integer>1<\/integer>/);
  assert.match(plist, /<key>Weekday<\/key><integer>4<\/integer>/);
  assert.match(plist, /<key>Hour<\/key><integer>9<\/integer>/);
  assert.match(plist, /<key>Minute<\/key><integer>15<\/integer>/);
});

test("daily plist has no weekday entry", () => {
  const daily = parseSchedule({ frequency: "daily", time: "07:00", timezone: "UTC" });
  const plist = buildLaunchAgentPlist({ spec: daily, command: "true", workingDirectory: "/tmp" });
  assert.doesNotMatch(plist, /<key>Weekday<\/key>/);
});

test("launch agent path is under Library/LaunchAgents", () => {
  assert.equal(launchAgentPath("/Users/test"), "/Users/test/Library/LaunchAgents/com.buy-scout.schedule.plist");
});

test("plist escaping protects XML", () => {
  const plist = buildLaunchAgentPlist({
    spec,
    command: "echo '<unsafe> & \"quoted\"'",
    workingDirectory: "/tmp/a&b",
  });
  assert.match(plist, /&lt;unsafe&gt; &amp; &quot;quoted&quot;/);
  assert.match(plist, /\/tmp\/a&amp;b/);
});
