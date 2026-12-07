---
name: context-restore
description: Use when a context snapshot is injected (=== CONTEXT SNAPSHOT ===) - ~/.claude/context_snapshot_<cwd>.md under 60 minutes old, after /clear, /context-refresh or a new session in the same directory - reads the snapshot, reports restored state, resumes work, then deletes the file. Injected automatically by the UserPromptSubmit hook.
---

# Context Restore

## Overview

Restores previous session state from the snapshot file (`~/.claude/context_snapshot_<cwd>.md`, path resolved by `~/.claude/hooks/snapshot-path.sh`; Windows PowerShell: `snapshot-path.ps1`, same path) after `/clear`, `/context-refresh` or session restart. Keyed by **working directory**, not `session_id`, because `/clear` mints a new `session_id` — cwd is the only handle that survives a clear. The snapshot is injected automatically into context by a hook. (Trade-off: two sessions clearing in the same directory share one snapshot.)

## When the Snapshot Appears

A `UserPromptSubmit` hook injects snapshot content (if fresh) wrapped in markers:

```
=== CONTEXT SNAPSHOT (自動復元) ===
[snapshot content]
=== END SNAPSHOT ===
```

When you see these markers, immediately follow the procedure below.

## Procedure

1. **Read the full snapshot** — parse: goal, progress, last action, next steps, key code/errors

2. **Report to user** (日本語で):
   ```
   [ゴール]のコンテキストを復元しました。次：[次のアクション]
   ```

3. **Resume work** — continue from snapshot's next actions immediately, no re-explanation needed

4. **Delete the snapshot** (per-cwd path; also remove the `.git.txt` sidecar that holds the verbatim git state): If the resume prompt names the snapshot path (a refresh does: one file per session), read that path, ignore any other snapshot the hook injected, and delete that path and its `.git.txt` instead of the per-cwd one.
   ```bash
   SNAP="$(bash ~/.claude/hooks/snapshot-path.sh)"; rm -f "$SNAP" "${SNAP%.md}.git.txt"
   ```
   Windows PowerShell:
   ```powershell
   $SNAP = & "$env:USERPROFILE\.claude\hooks\snapshot-path.ps1"; Remove-Item -LiteralPath $SNAP, ($SNAP -replace '\.md$', '.git.txt') -Force -ErrorAction SilentlyContinue
   ```

## When Something Is Missing

The snapshot is written by judgement and can leave things out (a URL, a draft's exact wording, an earlier detail). Before asking the user, look in this order:

1. **The appendix** at the end of the snapshot (`## 付録：会話記録からの自動抽出`, added by the context-refresh mod): the user's words verbatim, edited files, URLs seen in the conversation, and the transcript path. Edited files are only those written with Edit / Write / NotebookEdit; for a file changed by a shell command, search the transcript's Bash commands (`input.command`).
2. **The transcript** named there and in the mod's restore prompt. A refresh empties the conversation but the session's `.jsonl` keeps all of it; the part before the last `compact_boundary` is what was emptied. After `/clear` the old conversation is in the previous session's file instead: `ls -t ~/.claude/projects/<cwd key>/*.jsonl | head -3`.
   ```bash
   T=<transcript path>
   # the user's own words, oldest first
   jq -r 'select(.type=="user" and .origin.kind=="human") | .message.content | if type=="string" then . else (map(select(.type=="text") | .text) | join("\n")) end' "$T"
   # anything else: find a keyword, then read around the hit
   grep -n '<keyword>' "$T" | cut -c1-300 | tail -20
   ```
   Never read the whole file (it can be tens of MB): filter with `jq` / `grep` and cut long lines.

Ask the user only when neither has it.

## Rules

- Skip restore if snapshot is older than 60 minutes (hook won't inject stale files)
- Skip restore if no markers appear in context
- Delete snapshot after restore — prevents stale reload in next session
- Resume immediately — don't ask "should I continue?" just continue
