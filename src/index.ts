import { type Plugin, tool } from "@opencode-ai/plugin";
import {
  execGitBash,
  execGitBashScript,
  isWindows,
  resolveGitBashPath,
  toBashPath,
  truncateOutput,
} from "./git-bash";
import { formatBashResult, sanitizeBashOutput } from "./sanitize";

const PLUGIN_MARKER = "git-bash-opencode-plugin";

const BASH_TOOLS_GUIDANCE = `<GIT_BASH_TOOLS_PLUGIN>
You have Git Bash tools for Unix shell semantics. On Windows, **prefer them over PowerShell** for grep, find, sed, awk, head, tail, and pipe chains.

| Tool | Use when |
|------|----------|
| \`bashExec\` | Run any bash command (pipes, redirects, Unix builtins) |
| \`bashGrep\` | Search file contents (prefer over Select-String / raw grep in PowerShell) |
| \`bashFind\` | Find files by name, type, or path (prefer over Get-ChildItem for Unix-style find) |
| \`bashSed\` | Stream edit / search-replace in files |
| \`bashRead\` | Read file head/tail with line numbers |
| \`bashLs\` | List directory (ls -la style) |
| \`bashInfo\` | Check Git Bash path and availability |

Rules:
- On Windows, do NOT use \`head\`, \`tail\`, \`grep\`, \`find\` via PowerShell — use bash* tools.
- On Windows, do NOT run \`npm\`, \`npx\`, or \`node scripts/…\` via PowerShell — use \`bashExec\` (npm often fails or misbehaves in pwsh).
- Example: \`bashExec({ command: "npm run doctor" })\` or \`bashExec({ command: "node scripts/doctor.mjs" })\`
- For long multi-line scripts, use \`bashScript\` or keep \`bashExec\` commands concise.
- \`bashExec\` returns sanitized stdout; check exit code in the result header.
</GIT_BASH_TOOLS_PLUGIN>`;

export const GitBashToolsPlugin: Plugin = async ({ client, directory, $ }) => {
  const bashPath = await resolveGitBashPath();
  const active = isWindows() && bashPath !== null;

  await client.app.log({
    body: {
      service: PLUGIN_MARKER,
      level: "info",
      message: active
        ? `Git Bash tools active (${bashPath})`
        : isWindows()
          ? "Git Bash tools loaded (bash.exe not found — install Git for Windows)"
          : "Git Bash tools loaded (non-Windows: falls back to system bash)",
    },
  });

  async function run(command: string, maxChars = 12000): Promise<string> {
    const result = await execGitBash($, { directory, command });
    const cleaned = sanitizeBashOutput(result.stdout);
    const truncated = truncateOutput(cleaned, maxChars);
    return formatBashResult({
      command,
      stdout: truncated,
      exitCode: result.exitCode,
      bashPath: result.bashPath,
    });
  }

  return {
    config: async (config) => {
      if (!active) return;
      config.instructions = config.instructions ?? [];
      const hasMarker = config.instructions.some(
        (item) => typeof item === "string" && item.includes(PLUGIN_MARKER),
      );
      if (!hasMarker) {
        config.instructions.push(
          `${PLUGIN_MARKER}: on Windows prefer bash* plugin tools (bashExec, bashGrep, bashFind) over PowerShell for Unix commands`,
        );
      }
    },

    "experimental.chat.messages.transform": async (_input, output) => {
      if (!active || !output.messages.length) return;

      const firstUser = output.messages.find((m) => m.info.role === "user");
      if (!firstUser?.parts.length) return;
      if (firstUser.parts.some((p) => p.type === "text" && p.text.includes("<GIT_BASH_TOOLS_PLUGIN>"))) {
        return;
      }

      const ref = firstUser.parts[0];
      firstUser.parts.unshift({ ...ref, type: "text", text: BASH_TOOLS_GUIDANCE });
    },

    "experimental.session.compacting": async (_input, output) => {
      if (!active) return;
      output.context.push(`
## Git Bash Tools (${PLUGIN_MARKER})
On Windows prefer: bashExec, bashGrep, bashFind, bashSed, bashRead, bashLs.
Never use PowerShell for head/tail/grep/find/npm/npx — use bash* tools.
Git Bash: ${bashPath}
Workdir: ${toBashPath(directory)}
`);
    },

    "shell.env": async (_input, output) => {
      if (!bashPath) return;
      const gitUsrBin = bashPath.replace(/\\bin\\bash\.exe$/i, "\\usr\\bin");
      const gitBin = bashPath.replace(/\\bash\.exe$/i, "");
      const extra = [gitUsrBin, gitBin].filter(Boolean).join(";");
      if (extra) {
        output.env.PATH = output.env.PATH ? `${extra};${output.env.PATH}` : extra;
      }
    },

    tool: {
      bashInfo: tool({
        description:
          "Show Git Bash executable path and availability (prefer on Windows before bashExec)",
        args: {},
        async execute() {
          const resolved = await resolveGitBashPath();
          const lines = [
            `Platform: ${process.platform}`,
            `Git Bash: ${resolved ?? "(not found)"}`,
            `Working directory: ${directory}`,
            `Bash path: ${toBashPath(directory)}`,
            `Active: ${active ? "yes" : "no"}`,
          ];
          if (isWindows() && !resolved) {
            lines.push(
              "",
              "Install Git for Windows: https://git-scm.com/download/win",
              "Or set GIT_BASH_PATH to your bash.exe location.",
            );
          }
          return lines.join("\n");
        },
      }),

      bashExec: tool({
        description:
          "Execute a bash command via Git Bash (prefer over PowerShell on Windows for Unix tools, pipes, redirects)",
        args: {
          command: tool.schema
            .string()
            .describe("Bash command to run (e.g. grep -r pattern . | head -20)"),
          maxChars: tool.schema
            .number()
            .optional()
            .default(12000)
            .describe("Max output characters before truncation"),
        },
        async execute(args) {
          return run(args.command, args.maxChars);
        },
      }),

      bashGrep: tool({
        description:
          "Search file contents with grep via Git Bash (prefer over PowerShell Select-String)",
        args: {
          pattern: tool.schema.string().describe("Regex or literal pattern to search"),
          path: tool.schema
            .string()
            .optional()
            .default(".")
            .describe("File or directory to search"),
          recursive: tool.schema.boolean().optional().default(false),
          ignoreCase: tool.schema.boolean().optional().default(false),
          lineNumber: tool.schema.boolean().optional().default(true),
          maxLines: tool.schema.number().optional().default(200),
        },
        async execute(args) {
          const flags = [
            args.ignoreCase ? "-i" : "",
            args.lineNumber ? "-n" : "",
            args.recursive ? "-r" : "",
            "--binary-files=without-match",
          ]
            .filter(Boolean)
            .join(" ");
          const target = args.path === "." ? "." : `'${args.path.replace(/'/g, `'\\''`)}'`;
          const pattern = `'${args.pattern.replace(/'/g, `'\\''`)}'`;
          const command = `grep ${flags} ${pattern} ${target} 2>/dev/null | head -n ${args.maxLines}`;
          const result = await run(command, 16000);
          if (result.includes("(no output)")) {
            return "No matches found.";
          }
          return result;
        },
      }),

      bashFind: tool({
        description:
          "Find files via Git Bash find (prefer over PowerShell Get-ChildItem for Unix-style queries)",
        args: {
          path: tool.schema.string().optional().default(".").describe("Start directory"),
          name: tool.schema
            .string()
            .optional()
            .describe("Filename pattern (e.g. '*.ts' or 'index.ts')"),
          type: tool.schema
            .enum(["any", "file", "directory"])
            .optional()
            .default("any")
            .describe("Entry type filter"),
          maxDepth: tool.schema.number().optional().describe("Max directory depth"),
          maxResults: tool.schema.number().optional().default(200),
        },
        async execute(args) {
          const typeFlag =
            args.type === "file" ? "-type f" : args.type === "directory" ? "-type d" : "";
          const nameFlag = args.name ? `-name '${args.name.replace(/'/g, `'\\''`)}'` : "";
          const depthFlag =
            args.maxDepth !== undefined ? `-maxdepth ${args.maxDepth}` : "";
          const start = args.path === "." ? "." : `'${args.path.replace(/'/g, `'\\''`)}'`;
          const command = [
            `find ${start}`,
            depthFlag,
            typeFlag,
            nameFlag,
            `2>/dev/null | head -n ${args.maxResults}`,
          ]
            .filter(Boolean)
            .join(" ");
          const result = await run(command, 16000);
          if (result.includes("(no output)")) {
            return "No files found.";
          }
          return result;
        },
      }),

      bashSed: tool({
        description: "Run sed via Git Bash for search/replace or line extraction",
        args: {
          expression: tool.schema
            .string()
            .describe("sed expression (e.g. 's/foo/bar/g' or '-n 1,10p')"),
          file: tool.schema.string().describe("Target file path"),
          inPlace: tool.schema
            .boolean()
            .optional()
            .default(false)
            .describe("Edit file in place (-i)"),
        },
        async execute(args) {
          const file = `'${args.file.replace(/'/g, `'\\''`)}'`;
          const inplaceFlag = args.inPlace ? "-i" : "";
          const expr = `'${args.expression.replace(/'/g, `'\\''`)}'`;
          const command = `sed ${inplaceFlag} ${expr} ${file}`;
          return run(command, 12000);
        },
      }),

      bashRead: tool({
        description:
          "Read file head or tail with line numbers via Git Bash (prefer over PowerShell Get-Content -Head)",
        args: {
          file: tool.schema.string().describe("File path to read"),
          mode: tool.schema.enum(["head", "tail", "cat"]).optional().default("head"),
          lines: tool.schema.number().optional().default(50).describe("Lines for head/tail"),
          offset: tool.schema
            .number()
            .optional()
            .default(0)
            .describe("Skip first N lines before head (use with head mode)"),
        },
        async execute(args) {
          const file = `'${args.file.replace(/'/g, `'\\''`)}'`;
          let command: string;
          if (args.mode === "tail") {
            command = `tail -n ${args.lines} ${file}`;
          } else if (args.mode === "cat") {
            command = `cat ${file} | head -n ${args.lines}`;
          } else {
            const skip = args.offset > 0 ? `tail -n +${args.offset + 1} ${file} | ` : "";
            command = `${skip}head -n ${args.lines} ${file}`;
          }
          command = `${command} | nl -ba 2>/dev/null || ${command}`;
          return run(command, 16000);
        },
      }),

      bashLs: tool({
        description: "List directory contents via ls (prefer over dir/PowerShell on Windows)",
        args: {
          path: tool.schema.string().optional().default(".").describe("Directory to list"),
          all: tool.schema.boolean().optional().default(false).describe("Include hidden (-a)"),
          long: tool.schema.boolean().optional().default(true).describe("Long format (-l)"),
        },
        async execute(args) {
          const flags = [args.long ? "-l" : "", args.all ? "-a" : ""].filter(Boolean).join("");
          const target = args.path === "." ? "." : `'${args.path.replace(/'/g, `'\\''`)}'`;
          const command = `ls ${flags} ${target} 2>/dev/null`;
          return run(command, 12000);
        },
      }),

      bashScript: tool({
        description:
          "Run a multi-line bash script via Git Bash (prefer over inline bashExec for long scripts)",
        args: {
          script: tool.schema.string().describe("Bash script body (without shebang)"),
          maxChars: tool.schema.number().optional().default(12000),
        },
        async execute(args) {
          const result = await execGitBashScript($, {
            directory,
            script: args.script,
          });
          const cleaned = sanitizeBashOutput(result.stdout);
          const truncated = truncateOutput(cleaned, args.maxChars);
          return formatBashResult({
            command: "(script)",
            stdout: truncated,
            exitCode: result.exitCode,
            bashPath: result.bashPath,
          });
        },
      }),
    },
  };
};

export default GitBashToolsPlugin;