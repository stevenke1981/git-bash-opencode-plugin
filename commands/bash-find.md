---
description: Find files with bashFind (Git Bash find)
agent: build
---

Find files using `bashFind` plugin tool only (not PowerShell Get-ChildItem):

- path: `.` unless user specifies otherwise
- type: file (default for code search)
- maxResults: 200

If $ARGUMENTS is provided, use it as the `-name` pattern (e.g. `*.ts`).