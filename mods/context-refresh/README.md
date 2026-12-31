# Context Refresh

Keep the same session, without typing `/compact` or `/clear`.

- **The session id does not change.** `/clear` starts a new session. A refresh stays in the one you are in, so `/resume` shows a single entry.
- **The mod runs `/compact` for you.** When the context reaches 90%, it has Claude save a snapshot of the work, runs `/compact` itself, and starts Claude again from the snapshot. In auto mode you do nothing at all; other modes ask you before the snapshot is saved.

| | Session id | You type | What Claude continues from |
|---|---|---|---|
| `/clear` | New | `/clear`, then explain the work again | What you explain |
| `/compact` | Same | `/compact` | A summary |
| Automatic compaction | Same | Nothing | A summary |
| **Context Refresh** | **Same** | **Nothing** | **A snapshot file: goals and errors word for word, decisions, next steps. Claude searches the full transcript for anything missing** |

## Install

```text
/plugin install context-refresh --marketplace torifo/skills-context-continuity
```

## Use it

Ask in plain words, or type the command:

- "Refresh the context" (in Japanese, 「コンテキストリフレッシュして」 or 「コンリフ」)
- "Refresh the context, then go on with the failing test"
- `/context-refresh`

It also starts by itself when a turn ends with the context at 90% or more. Inside a long turn, Claude gets a note at 80% and again at 90% that asks it to refresh before going further.

The skills and the on-screen messages are written mostly in Japanese. Claude follows them in any language.

## Set up

Turn off automatic compaction in `~/.claude/settings.json`, then start a new session. Otherwise Claude Code summarizes the conversation before the refresh at 90% can run.

```json
{ "env": { "DISABLE_AUTO_COMPACT": "1" } }
```

Do not set `DISABLE_COMPACT`: the mod empties the conversation through `/compact`.

## What it reads, writes and runs

Everything stays on your computer. The plugin makes no network requests of its own and collects no analytics. As with any file Claude reads, what it reads back from the snapshot becomes part of your conversation with Claude.

| | What | Why |
|---|---|---|
| Reads | The current session's messages | To add your own words, Claude's last reply, edited files and URLs to the snapshot |
| Reads | The current session's transcript in `~/.claude/projects` | Only when something is missing from the snapshot after a refresh |
| Reads | `~/.claude/hooks/ctx-config.sh`, if you made one | Your thresholds, and whether to refresh a large conversation left idle for 55 minutes (off unless you turn it on) |
| Writes | `~/.claude/context_snapshot_*.md` and `.git.txt` | The snapshot, and the output of `git status` and `git diff`. Claude deletes both after the restore |
| Writes | `~/.claude/context-refresh-<session>.log` | The mod's last 300 decisions, for troubleshooting |
| Runs | `/compact`, answered by the mod itself | To empty the conversation without a summary |

The mod also adds its notes at 80% and 90% to the results of Claude's tool calls, and submits the prompt that starts the restore. It raises a Claude Code notification when an automatic refresh starts, finishes or stops. It starts no other program and approves no permission prompt. In the default and accept-edits modes, Claude Code asks you before the snapshot is saved. In `dontAsk` mode the save is denied and the refresh stops.

A snapshot holds parts of your conversation and your uncommitted changes. If a refresh stops partway, its snapshot stays in `~/.claude` until you delete it.

## Troubleshooting

- **Nothing happens at 90%:** check that `DISABLE_AUTO_COMPACT` is set, and that the session started after you set it.
- **A refresh stopped partway:** the message names the snapshot. Ask Claude to restore from that file.
- **No clear reason:** read the session's log in `~/.claude`.

Report a problem at [GitHub Issues](https://github.com/torifo/skills-context-continuity/issues). For settings and design notes, see the [full documentation](https://github.com/torifo/skills-context-continuity).

## License

MIT
