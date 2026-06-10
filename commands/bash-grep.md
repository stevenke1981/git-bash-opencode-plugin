---
description: Search code with bashGrep (Git Bash grep)
agent: build
---

Search using `bashGrep` plugin tool only (not PowerShell Select-String):

- pattern: extract from $ARGUMENTS or ask user
- path: current project root unless specified
- recursive: true for codebase search
- lineNumber: true

If $ARGUMENTS is provided, use it as the search pattern.