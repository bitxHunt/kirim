import { homedir } from "node:os";
import { join, resolve } from "node:path";

const APP = "kirim";

/** Expands a leading `~` so config files can use home-relative paths. */
export function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

function xdg(env: NodeJS.ProcessEnv, envVar: string, fallback: string): string {
  const value = env[envVar];
  // XDG spec: relative values are invalid and must be ignored.
  return value?.startsWith("/") ? value : join(homedir(), fallback);
}

export interface AppPaths {
  /** The applicant profile (personal data). Lives outside the repo. */
  readonly profileFile: string;
  /** Per-portal fill settings (`kirim config`). */
  readonly settingsFile: string;
  /** The application sheet (CSV). */
  readonly applicationsFile: string;
  /** Private app data (browser profile, snapshots). */
  readonly dataDir: string;
  /** Persistent browser profile, so portal logins survive between runs. */
  readonly browserDir: string;
}

export function appPaths(env: NodeJS.ProcessEnv = process.env): AppPaths {
  const override = env.KIRIM_PROFILE;
  const dataDir = join(xdg(env, "XDG_DATA_HOME", ".local/share"), APP);
  const configDir = join(xdg(env, "XDG_CONFIG_HOME", ".config"), APP);
  const settingsOverride = env.KIRIM_SETTINGS;
  return {
    profileFile: override ? resolve(expandHome(override)) : join(configDir, "profile.json"),
    settingsFile: settingsOverride
      ? resolve(expandHome(settingsOverride))
      : join(configDir, "settings.json"),
    applicationsFile: join(dataDir, "applications.csv"),
    dataDir,
    browserDir: join(dataDir, "browser"),
  };
}
