/** Strip noisy lines from bash/shell output for cleaner AI context. */
export function sanitizeBashOutput(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      if (/^warning: in the working copy of /i.test(line)) return false;
      if (/^bash: cannot set terminal process group/i.test(line)) return false;
      if (/^bash: no job control in this shell/i.test(line)) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function formatBashResult(input: {
  command: string;
  stdout: string;
  exitCode: number;
  bashPath: string;
}): string {
  const { command, stdout, exitCode, bashPath } = input;
  const body = stdout || "(no output)";
  const status = exitCode === 0 ? "ok" : `exit ${exitCode}`;
  return [`[bash ${status}] ${command}`, `shell: ${bashPath}`, "", body].join("\n");
}