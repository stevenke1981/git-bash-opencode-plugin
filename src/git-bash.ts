import { access, constants } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Shell = (strings: TemplateStringsArray, ...values: unknown[]) => {
  cwd(path: string): { text(): Promise<string> };
  text(): Promise<string>;
};

const WINDOWS_BASH_CANDIDATES = [
  process.env.GIT_BASH_PATH,
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
  "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
].filter((value): value is string => Boolean(value));

let cachedBashPath: string | null | undefined;

/** Convert Windows path to Git Bash POSIX path (e.g. D:\foo -> /d/foo). */
export function toBashPath(winPath: string): string {
  const normalized = winPath.replace(/\\/g, "/");
  const match = normalized.match(/^([A-Za-z]):\/(.*)$/);
  if (match) {
    return `/${match[1].toLowerCase()}/${match[2]}`;
  }
  return normalized;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    try {
      await access(path, constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }
}

/** Resolve Git Bash executable; returns null on non-Windows or when not found. */
export async function resolveGitBashPath(): Promise<string | null> {
  if (cachedBashPath !== undefined) {
    return cachedBashPath;
  }

  if (process.platform !== "win32") {
    cachedBashPath = null;
    return null;
  }

  for (const candidate of WINDOWS_BASH_CANDIDATES) {
    if (await fileExists(candidate)) {
      cachedBashPath = candidate;
      return candidate;
    }
  }

  cachedBashPath = null;
  return null;
}

export function isWindows(): boolean {
  return process.platform === "win32";
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export type BashExecResult = {
  stdout: string;
  exitCode: number;
  bashPath: string;
};

export type BashExecOptions = {
  directory: string;
  command: string;
  timeoutMs?: number;
};

/**
 * Run a command through Git Bash on Windows, or system bash elsewhere.
 * Uses -lc for login shell so PATH includes Git usr/bin utilities.
 */
export async function execGitBash(
  $: Shell,
  options: BashExecOptions,
): Promise<BashExecResult> {
  const bashPath = (await resolveGitBashPath()) ?? "bash";
  const cwd = toBashPath(options.directory);
  const script = `cd ${shellQuote(cwd)} && ${options.command}`;

  try {
    const stdout = (
      await $`"${bashPath}" -lc ${script}`.cwd(options.directory).text()
    ).trim();
    return { stdout, exitCode: 0, bashPath };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const exitMatch = message.match(/exit code[:\s]+(\d+)/i);
    const exitCode = exitMatch ? Number(exitMatch[1]) : 1;
    return { stdout: message.trim(), exitCode, bashPath };
  }
}

/** Write a multi-line script to a temp file and execute via Git Bash. */
export async function execGitBashScript(
  $: Shell,
  options: { directory: string; script: string },
): Promise<BashExecResult> {
  const { writeFile, unlink } = await import("node:fs/promises");
  const scriptPath = join(tmpdir(), `oc-git-bash-${Date.now()}.sh`);

  try {
    await writeFile(scriptPath, options.script, "utf8");
    const bashScript = toBashPath(scriptPath);
    return await execGitBash($, {
      directory: options.directory,
      command: `bash ${shellQuote(bashScript)}`,
    });
  } finally {
    await unlink(scriptPath).catch(() => {});
  }
}

export function truncateOutput(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars)}\n\n...(truncated, ${text.length} chars total)`;
}