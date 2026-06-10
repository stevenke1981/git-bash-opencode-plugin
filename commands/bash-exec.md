---
description: Run a bash command via Git Bash plugin tools
agent: build
---

Run the following via `bashExec` (never PowerShell on Windows for Unix commands):

```
$ARGUMENTS
```

If no arguments, call `bashInfo` first to confirm Git Bash is available.