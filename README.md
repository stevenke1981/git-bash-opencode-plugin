# git-bash-opencode-plugin

Global OpenCode plugin that wraps **Git Bash** (Git for Windows) as dedicated tools, so AI agents use Unix shell semantics on Windows instead of PowerShell.

Complements [opencode-git-tools](https://github.com/stevenke1981/git-opencode-plugin) (Git operations). This plugin covers **general bash/Unix commands**: `grep`, `find`, `sed`, `head`, `tail`, pipes, and arbitrary scripts.

## For humans — quick start

### Prerequisites

#### 1. Install Git Bash (required on Windows)

This plugin depends on **Git for Windows**, which ships `bash.exe` and Unix utilities (`grep`, `find`, `sed`, `awk`, etc.).

**Download & install**

1. Go to [https://git-scm.com/download/win](https://git-scm.com/download/win)
2. Download the installer (64-bit recommended)
3. Run the installer with default options, or ensure these are enabled:
   - **Git Bash Here**
   - **Git from the command line and also from 3rd-party software** (adds `git` to PATH)
4. Finish installation

**Default `bash.exe` location**

```
C:\Program Files\Git\bin\bash.exe
```

**Verify installation**

```powershell
& "C:\Program Files\Git\bin\bash.exe" -lc "echo Git Bash OK"
```

Expected output: `Git Bash OK`

**Custom install path**

If Git Bash is not in the default location, set an environment variable before starting OpenCode:

```powershell
# PowerShell (current session)
$env:GIT_BASH_PATH = "D:\Tools\Git\bin\bash.exe"

# Permanent (User)
[Environment]::SetEnvironmentVariable("GIT_BASH_PATH", "D:\Tools\Git\bin\bash.exe", "User")
```

#### 2. Install OpenCode

Install [OpenCode](https://opencode.ai/) and ensure `opencode` is available in your terminal.

#### 3. Node.js or Bun (for install script)

The global installer requires **Node.js** or **Bun** to run `scripts/install-global.mjs`.

---

## Features

- **8 Bash tools**: `bashInfo`, `bashExec`, `bashGrep`, `bashFind`, `bashSed`, `bashRead`, `bashLs`, `bashScript`
- **Auto-context injection** on Windows when Git Bash is detected
- **Compaction context** preserves bash tool guidance after session compaction
- **`shell.env` hook** prepends Git `usr/bin` to PATH for built-in shell
- **Slash commands**: `/bash-exec`, `/bash-grep`, `/bash-find`

## Install

Clone this repository:

```bash
git clone https://github.com/stevenke1981/git-bash-opencode-plugin.git
cd git-bash-opencode-plugin
```

**Windows**

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

**Linux / macOS** (uses system `bash` as fallback)

```bash
bash install.sh
```

Or run the installer directly:

```bash
node scripts/install-global.mjs
```

Restart OpenCode after install.

### What gets installed

| Path | Purpose |
|------|---------|
| `~/.config/opencode/plugins/git-bash-opencode-plugin/index.ts` | Plugin entrypoint |
| `~/.config/opencode/plugins/git-bash-opencode-plugin/git-bash.ts` | Git Bash path resolution and execution |
| `~/.config/opencode/plugins/git-bash-opencode-plugin/sanitize.ts` | Output cleanup helper |
| `~/.config/opencode/commands/bash-*.md` | Slash commands |

### OpenCode loading note

OpenCode auto-loads files directly under `~/.config/opencode/plugins/`.
The installer keeps helper modules in `plugins/git-bash-opencode-plugin/` next
to `index.ts`; do not copy `git-bash.ts` or `sanitize.ts` into the plugins root,
because they are imports, not standalone plugins.

## Verify

```bash
opencode run "call bashInfo and show the result"
```

```bash
opencode run "use bashGrep to search for 'Plugin' in src/"
```

In the TUI: `/bash-grep pattern`

## Tools reference

| Tool | Description |
|------|-------------|
| `bashInfo` | Git Bash path, platform, availability |
| `bashExec` | Run any bash command (pipes, redirects) |
| `bashGrep` | grep with recursive/ignore-case options |
| `bashFind` | find by name, type, depth |
| `bashSed` | sed expressions (optional in-place) |
| `bashRead` | head / tail / cat with line numbers |
| `bashLs` | ls -la style directory listing |
| `bashScript` | Execute multi-line bash script via temp file |

## Project structure

```
git-bash-opencode-plugin/
├── src/
│   ├── index.ts       # Plugin: tools + hooks
│   ├── git-bash.ts    # Path resolution & execution
│   └── sanitize.ts    # Output cleanup
├── commands/          # Slash commands (copied on install)
├── scripts/
│   └── install-global.mjs
└── install.ps1 / install.sh
```

## How it works

1. Resolves `bash.exe` from Git for Windows (or `GIT_BASH_PATH`)
2. Runs commands via `bash -lc "cd '/d/project' && …"` for correct working directory
3. Sanitizes output (strips job-control noise, CRLF warnings)
4. Injects `<GIT_BASH_TOOLS_PLUGIN>` guidance so models prefer `bash*` over PowerShell

## For AI agents — operating instructions

<!-- AGENT_README: git-bash-opencode-plugin v1.0 -->

You have **bash\*** plugin tools for Unix shell semantics. On Windows, prefer
them for `grep`, `find`, `sed`, `awk`, `head`, `tail`, pipes, redirects, and
`bash install.sh` workflows.

### Decision: when to USE bash*

| Task | Tool |
|------|------|
| Check availability | `bashInfo` |
| One-line Unix command | `bashExec` |
| Search file contents | `bashGrep` |
| Find files by name/type | `bashFind` |
| Extract/replace lines | `bashSed` |
| Read head/tail with line numbers | `bashRead` |
| List directory Unix-style | `bashLs` |
| Multi-line script | `bashScript` |

### Decision: when NOT to use

| Situation | Use instead |
|-----------|-------------|
| Git workflow | `git*` tools from opencode-git-tools |
| Node/npm commands on Windows | PowerShell is fine |
| Native Windows cmdlets | PowerShell is fine |
| File edits | OpenCode edit tools |

### Rules

1. Run `bashInfo` when Git Bash availability is unknown
2. Prefer `bashGrep`/`bashFind` over PowerShell string searches for Unix-style queries
3. Prefer `bashScript` for multi-line scripts instead of huge inline commands
4. Keep helper modules under `plugins/git-bash-opencode-plugin/`; only `index.ts` is the plugin entrypoint

<!-- END_AGENT_README -->

## Use with opencode-git-tools

For a complete Windows agent workflow, install both plugins:

| Plugin | Tools |
|--------|-------|
| [opencode-git-tools](https://github.com/stevenke1981/git-opencode-plugin) | `gitStatus`, `gitCommit`, `gitDiff`, … |
| **git-bash-opencode-plugin** | `bashGrep`, `bashFind`, `bashExec`, … |

## Troubleshooting

| Symptom | Fix |
|---------|-----|
| `bashInfo` shows "not found" | Install [Git for Windows](https://git-scm.com/download/win) or set `GIT_BASH_PATH` |
| Plugin not loaded | Run `install.ps1`, check `~/.config/opencode/opencode.jsonc`, restart OpenCode |
| AI still uses PowerShell | Run `/bash-grep` or `/bash-exec`; guidance injects on first message in Windows |
| Need `bash install.sh` or Unix pipes | Use `bashExec` — PowerShell is fine for `npm` / `node` |

## License

MIT
