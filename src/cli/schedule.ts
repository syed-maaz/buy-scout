import "../core/env.js";
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { describeSchedule, nextRuns, parseSchedule } from "../core/schedule.js";
import { buildLaunchAgentPlist, launchAgentPath, LAUNCH_AGENT_LABEL } from "../core/schedule-install.js";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function run(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function main(): void {
  const raw = arg("spec");
  if (!raw) throw new Error("--spec is required (JSON ScheduleSpec)");
  const spec = parseSchedule(JSON.parse(raw));
  if (spec.frequency === "manual") throw new Error("manual schedules cannot be installed");
  const command = arg("command") ?? "npm run --silent daily";
  const cwd = resolve(arg("cwd") ?? process.cwd());
  const label = arg("label") ?? LAUNCH_AGENT_LABEL;
  const plist = buildLaunchAgentPlist({ spec, command, workingDirectory: cwd, label });
  const path = launchAgentPath(homedir(), label);
  const target = `gui/${process.getuid?.() ?? ""}/${label}`;

  if (flag("dry-run") || (!flag("install") && !flag("uninstall") && !flag("pause") && !flag("resume") && !flag("status"))) {
    console.log(`# ${describeSchedule(spec)}`);
    console.log(plist);
    console.log(`# next: ${nextRuns(spec, new Date(), 3).map((date) => date.toISOString()).join(", ")}`);
    console.log(`# cron: ${scheduleCron(spec)}`);
    return;
  }

  if (flag("status")) {
    console.log(JSON.stringify({ label, path, installed: existsSync(path), loaded: run("launchctl", ["print", target]) }, null, 2));
    return;
  }
  if (flag("uninstall")) {
    if (existsSync(path)) {
      run("launchctl", ["bootout", target]);
      unlinkSync(path);
      console.log(`Removed ${path}`);
    } else console.log("Not installed");
    return;
  }
  if (flag("pause")) {
    console.log(run("launchctl", ["bootout", target]) || `Paused ${label}`);
    return;
  }
  if (flag("resume")) {
    console.log(run("launchctl", ["bootstrap", `gui/${process.getuid?.() ?? ""}`, path]) || `Resumed ${label}`);
    return;
  }
  if (flag("install")) {
    mkdirSync(`${homedir()}/Library/LaunchAgents`, { recursive: true });
    writeFileSync(path, plist, { mode: 0o600 });
    run("launchctl", ["bootout", target]);
    console.log(run("launchctl", ["bootstrap", `gui/${process.getuid?.() ?? ""}`, path]) || `Installed ${path}`);
    console.log(`Next: ${nextRuns(spec, new Date(), 3).map((date) => date.toISOString()).join(", ")}`);
  }
}

function scheduleCron(spec: ReturnType<typeof parseSchedule>): string {
  const [hour, minute] = spec.time.split(":");
  if (spec.frequency === "daily") return `${Number(minute)} ${Number(hour)} * * *`;
  const days = spec.weekdays.map((day) => (day === 7 ? 0 : day)).sort((a, b) => a - b);
  return `${Number(minute)} ${Number(hour)} * * ${days.join(",")}`;
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
