import type { ScheduleSpec } from "./schedule.js";

export const LAUNCH_AGENT_LABEL = "com.buy-scout.schedule";

export interface LaunchAgentOptions {
  spec: ScheduleSpec;
  command: string;
  workingDirectory: string;
  label?: string;
  stdoutPath?: string;
  stderrPath?: string;
}

function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function calendarEntries(spec: ScheduleSpec): string {
  const [hour, minute] = spec.time.split(":").map(Number);
  const days = spec.frequency === "weekly" ? spec.weekdays : [];
  if (days.length === 0) {
    return `<dict><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>${minute}</integer></dict>`;
  }
  return days
    .map(
      (weekday) =>
        `<dict><key>Weekday</key><integer>${weekday}</integer><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>${minute}</integer></dict>`,
    )
    .join("\n        ");
}

/** Pure macOS LaunchAgent generator; installation is a separate opt-in step. */
export function buildLaunchAgentPlist(options: LaunchAgentOptions): string {
  const label = options.label ?? LAUNCH_AGENT_LABEL;
  const stdout = options.stdoutPath ?? `${options.workingDirectory}/data/schedule.log`;
  const stderr = options.stderrPath ?? `${options.workingDirectory}/data/schedule.err.log`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-lc</string>
    <string>${xml(options.command)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(options.workingDirectory)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>TZ</key>
    <string>${xml(options.spec.timezone)}</string>
  </dict>
  <key>StartCalendarInterval</key>
  <array>
    ${calendarEntries(options.spec)}
  </array>
  <key>StandardOutPath</key>
  <string>${xml(stdout)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(stderr)}</string>
  <key>RunAtLoad</key>
  <false/>
</dict>
</plist>
`;
}

export function launchAgentPath(home: string, label = LAUNCH_AGENT_LABEL): string {
  return `${home}/Library/LaunchAgents/${label}.plist`;
}
