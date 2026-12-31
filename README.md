[English](#english) | [日本語](#日本語)

---

## English

### skills-context-continuity

![A full Claude Code conversation before and after a refresh: 818,480 tokens per request, then 104,070](docs/before-after.png)

> Context snapshot, clear, and restore — seamless session continuity for Claude Code

[Claude Code](https://claude.ai/code) skills, the hooks that make them automatic, and an optional mod:

- **`context-snapshot-clear`** — when context usage grows too large, snapshots the complete session state (goals in the user's own words, decisions, in-progress code, errors verbatim, executable next actions), then `/clear`s. Git state (`git status` / `diff` / `diff --cached`) is dumped verbatim to a `.git.txt` sidecar by shell redirection — the model never re-emits what already exists on disk, which keeps snapshotting fast.
- **`context-restore`** — after `/clear` (or a fresh session in the same directory), reads the snapshot back, reports the restored goal, resumes work, and deletes the snapshot + sidecar.
- **`hooks/`** — `snapshot-path.sh` (single source of truth for the snapshot path) and `restore-context.sh` (a `UserPromptSubmit` hook that auto-injects a fresh snapshot into context, so restoration needs zero manual steps), plus their PowerShell twins `snapshot-path.ps1` / `restore-context.ps1` for native Windows.
- **`mods/context-refresh`** (experimental) — a plugin that adds `/context-refresh`, made of a mod and the skills `context-snapshot-refresh` and `context-restore`: the same snapshot, but instead of `/clear` a mod empties the conversation in place, so the session id stays and `/resume` keeps one session. The mod then starts `context-restore` by itself, and also runs the whole thing automatically when a turn ends at 90% context or more. Inside a long turn it asks Claude, from 80% on, to refresh before going further. See [/context-refresh](#context-refresh-keep-the-session-id).

#### Getting notified of new versions

New versions are published as [GitHub Releases](https://github.com/torifo/skills-context-continuity/releases), each with a note of what changed.

1. Open the repository page and choose **Watch → Custom → Releases → Apply**.
2. GitHub then notifies you (by email and in its notification inbox) each time a release is published. Ordinary pushes do not notify.
3. To update the `/context-refresh` plugin, run `claude plugin update context-refresh@torifo-context`. For the parts you copied, run the commands under Install again (they overwrite the copies under `~/.claude`). Then restart Claude Code. `claude plugin list` shows the plugin's version.

#### Why cwd-keyed paths

`/clear` mints a brand-new `session_id`, so anything keyed by session id is orphaned the moment you clear. Snapshots are instead keyed by **working directory** (`~/.claude/context_snapshot_<encoded-cwd>.md`) — the only handle that survives a clear. If there is no exact-cwd snapshot, the hook walks the directory **hierarchy** (ancestors, and descendants up to 3 levels, each confirmed against the real filesystem so lookalike siblings never match): one fresh candidate → auto-inject; several → list them and ask instead of guessing.

#### Install

These steps install the `/clear` version. `/context-refresh` is a plugin and does not need them: see [its own install step](#install-context-refresh).

```bash
rm -rf /tmp/skills-context-continuity
git clone https://github.com/torifo/skills-context-continuity /tmp/skills-context-continuity
mkdir -p ~/.claude/skills ~/.claude/hooks
cp -r /tmp/skills-context-continuity/context-snapshot-clear /tmp/skills-context-continuity/mods/context-refresh/skills/context-restore ~/.claude/skills/
cp /tmp/skills-context-continuity/hooks/snapshot-path.sh /tmp/skills-context-continuity/hooks/restore-context.sh ~/.claude/hooks/
```

Then register the hook: merge `hooks/settings.example.json` into your `~/.claude/settings.json` (the `UserPromptSubmit` entry). Without the hook the skills still work — you just run the restore step manually.

#### Windows

| Environment | Install | Hook entry |
|---|---|---|
| WSL | the bash steps above, inside WSL | `hooks/settings.example.json` |
| Native Windows (with or without Git for Windows) | the PowerShell steps below | `hooks/settings.windows.example.json` |

```powershell
Remove-Item -Recurse -Force "$env:TEMP\skills-context-continuity" -ErrorAction SilentlyContinue
git clone https://github.com/torifo/skills-context-continuity "$env:TEMP\skills-context-continuity"
$src = "$env:TEMP\skills-context-continuity"
# No git? Download the ZIP instead:
#   Invoke-WebRequest https://github.com/torifo/skills-context-continuity/archive/refs/heads/main.zip -OutFile "$env:TEMP\scc.zip"
#   Expand-Archive -Force "$env:TEMP\scc.zip" "$env:TEMP"; $src = "$env:TEMP\skills-context-continuity-main"
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills", "$env:USERPROFILE\.claude\hooks" | Out-Null
Copy-Item -Recurse -Force "$src\context-snapshot-clear", "$src\mods\context-refresh\skills\context-restore" "$env:USERPROFILE\.claude\skills\"
Copy-Item -Force "$src\hooks\*.ps1", "$src\hooks\*.sh" "$env:USERPROFILE\.claude\hooks\"
```

Then merge `hooks/settings.windows.example.json` into `%USERPROFILE%\.claude\settings.json`. The hook runs in PowerShell (`"shell": "powershell"`), so Git for Windows is optional. The `.sh` and `.ps1` scripts build the same file name, so Claude may save a snapshot from Git Bash or from PowerShell and the hook still finds it. The PowerShell scripts are written for Windows PowerShell 5.1 and PowerShell 7 (tested on PowerShell 7). PowerShell's start-up time (about half a second) is added to each prompt.

#### Usage

```
context is at 75%, snapshot and clear        # or let your own trigger rule invoke it
```

After `/clear`, just send any prompt — the hook injects the snapshot automatically and `context-restore` resumes from "next actions".

#### /context-refresh (keep the session id)

Experimental. Checked with the mod's tests (`claude plugin test mods/context-refresh`) and in real desktop-app sessions: in 14 refreshes on December 22 and 23, 2026, the size of the next request went from 471,000–818,000 tokens to 104,000–133,000, about that of a brand-new session there (system prompt, tools and CLAUDE.md included), with the same session id. Emptying itself took 21 ms.

`/clear` starts a new session, so the conversation before it ends up in a different `/resume` entry. `/context-refresh` keeps the same session and still ends with an almost empty context:

1. Claude calls the mod's tool, `mcp__context-refresh__refresh`: when you ask in plain words, or because the mod asked it to (`/context-refresh`, the 90% trigger). The turn that calls the tool writes the same snapshot and `.git.txt` as `context-snapshot-clear`, then just ends. Other turns that end meanwhile (a background Monitor's events, your next message) are ignored.
2. When the turn ends, the mod looks in `~/.claude` for the snapshot written during this run (by modification time). It does not predict the file name, so it still finds the snapshot when Claude's shell `cd`s before writing. A file that another session named as its own (`.s-<its session id>.md`) is never taken. If several were written, it prefers the current directory's, then the project root's.
3. Before emptying, the mod appends an appendix to the snapshot, taken mechanically from the conversation: your messages verbatim (up to 500 characters each), Claude's last reply before the refresh (up to 4,000 characters, since the first thing you say when you come back may answer it), the files edited with Edit / Write / NotebookEdit (not those a shell command rewrote; the appendix says to search the transcript for those), the URLs that came up, and the path of the session's transcript. A snapshot written by judgement can leave such things out; in one real run it missed two published pages and a Slack thread. If the appendix cannot be made, the refresh goes on with the snapshot as written.
4. The mod runs `/compact` and answers that compaction itself with one marker line, so no summary is made. One line is the minimum: the engine refuses a compaction that leaves no message.
5. The mod submits a prompt that starts `context-restore` and names the transcript. The prompt names the snapshot's path and Claude reads that file: `restore-context.sh` goes by folder and does not inject a session's own file. If the restore prompt never starts, the stop notice names the file to ask Claude to restore from. The conversation is empty now, but the transcript `.jsonl` still holds all of it, so for anything the snapshot and the appendix lack, `context-restore` searches the transcript before asking you. The prompt also lists what you said while the snapshot was being written, or says that nothing arrived, so Claude need not search the transcript for it. Messages from other sessions and subagents are listed separately and marked as not yours.

You can also just ask for it in plain words (「コンテキストリフレッシュして」, 「コンリフ」 for short, or "refresh the context"). The mod registers a tool, `mcp__context-refresh__refresh`, that Claude calls first; Claude then writes the snapshot in the same turn and the mod does the rest. It also starts by itself when a turn ends normally with the context at 90% or more.

It can also refresh a large conversation that you leave alone. On a subscription the prompt cache lives one hour, and coming back after that rewrites the whole conversation at about 40 times the price of reading it; the larger the conversation, the more that costs. With `CTX_IDLE_REFRESH_TOKENS=500000` in `~/.claude/hooks/ctx-config.sh`, a turn that ends with 500,000 tokens or more starts a 55-minute wait. If no new turn has started and no subagent is running when it runs out, the mod refreshes while the cache is still warm, so you come back to a small conversation. That restore reports and waits for you: it may read the state of what you were waiting on (a booking, a release, CI) and put that in the report, but it starts no other work. The wait survives the engine reloading the mod, and it is dropped after 59 minutes, so a computer that slept past the cache's life does not refresh for nothing. Off unless set. In six days of real use, 57 such runs all restored, all but one in 40 to 130 seconds.

A turn that starts below that can still fill the window before it ends: one real turn went from 72% to 98% in 142 tool calls, and the end-of-turn check never ran. So the mod also looks at the context after every tool call of the main conversation and, past a level, adds a note to that tool's result. Claude reads the note; you never see it.

| Level | Note to Claude |
|---|---|
| 80% or more | Estimate what is left of this request. If it is long (15 or more tool calls, large files or long output, waiting on subagents), finish the current step and call the tool; if it is short, finish as you are. |
| 90% or more | Finish only the current step, then call the tool before anything else: further on, a snapshot may no longer fit. |

Each level is given once per turn, so a turn that starts above 80% is asked at its first tool call. A subagent's tool calls and a refresh already under way get no note. The snapshot records the rest of the request as its next actions, and the restore turn carries on from there. Whether Claude calls the tool is its own judgement: the note asks, it does not stop the turn.

##### Install /context-refresh

In a terminal session (Claude Code 2.1.287 or later):

```text
/plugin install context-refresh --marketplace torifo/skills-context-continuity
```

Or from your shell (Claude Code 2.1.292 or later; `claude update` gets you there), which also covers the desktop app and VS Code on the same computer:

```bash
claude plugin install context-refresh --marketplace torifo/skills-context-continuity
```

Then turn off automatic compaction in `~/.claude/settings.json`, which a plugin cannot do for you, and start a new session:

```json
{ "env": { "DISABLE_AUTO_COMPACT": "1" } }
```

The snapshot is saved in `~/.claude`, a folder Claude Code protects. In auto mode it is saved without asking you. In the default and accept-edits modes Claude Code asks you first, and no allow rule turns that off, so a refresh that starts by itself waits at the question until you answer. In `dontAsk` mode the save is denied and the refresh stops.

It works on macOS, Linux and native Windows, and in WSL from a terminal (the desktop app does not load plugins in WSL sessions). The mod runs inside Claude Code and starts no other program; on Windows it uses `USERPROFILE` and the `C:/…` form of paths, as `snapshot-path.ps1` does. Windows is checked with the mod's tests under Windows paths, not yet on a real machine.

**If you installed it by copying (0.4.6 or earlier)**, remove that copy, or it silently wins over the plugin and updates never reach you: take `~/.claude/mods/context-refresh` out of `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json`, then delete `~/.claude/mods/context-refresh` and `~/.claude/skills/context-snapshot-refresh`. Keep `~/.claude/skills/context-restore` if you also use the `/clear` version.

`DISABLE_AUTO_COMPACT` turns off only Claude Code's automatic compaction. Recent versions (seen in 2.1.309) prepare the summary in the background and swap it in at around 73–79% of a 1M window, so the conversation is summarized before the mod's 90% is reached and the refresh never runs. Do not use `DISABLE_COMPACT` instead: it also switches off `/compact` and the compaction the mod uses to empty the conversation. With automatic compaction off, a single turn that runs past the limit is held back only by the mod's notes at 80% and 90%, which ask Claude to refresh and do not force it; run `/compact` by hand if a turn fills the window anyway.

The setting is read when a session's process starts, so a session that was already running before you added it (a long-lived desktop app session, for example) does not have it. Restart that process and reopen the session: quit the desktop app with ⌘Q and open the session again, or in a terminal exit and run `claude --resume <session id>`. The session id stays the same and the plugin is loaded. `claude plugin list` shows `context-refresh@torifo-context` as enabled.

If you ask for a refresh in a session without the mod, `context-snapshot-refresh` writes no snapshot and tells you to restart instead. A snapshot left on disk would be injected into your next prompt and mix a restore into the refresh.

Optional settings (nothing here is bundled):

- `~/.claude/hooks/ctx-config.sh`, read if present: `CTX_AUTO_REFRESH_THRESHOLD` changes the 90% trigger, and `CTX_HIGH_THRESHOLD` the 80% at which the notes inside a turn begin. `CTX_IDLE_REFRESH_TOKENS` turns on the refresh of an idle conversation of that many tokens or more (off when missing or 0).
- A `Notification` hook with the matcher `plugin_notification` in `~/.claude/settings.json` receives the mod's notifications as `title` and `message`, to show on your desktop as you like. The mod raises one when the 90% automatic run starts or finishes, and whenever a run stops partway (manual and idle runs too); the idle refresh starts and finishes without one. In the desktop app they reach only such a hook. Up to 0.5.0 the mod ran `~/.claude/hooks/ctx-notify-send.sh` instead; it no longer does.

Each session keeps the mod's last 300 decisions in `~/.claude/context-refresh-<session>.log`, to read when a refresh stops for no clear reason.

#### Tuning knobs (defaults are deliberate — change them here if you want different behavior)

| Behavior | Default | Where to change |
|---|---|---|
| Snapshot freshness window | 60 min (older snapshots are not auto-injected; `Read` them manually) | `hooks/restore-context.sh` → `is_fresh()` (`-mmin -60`); `hooks/restore-context.ps1` → `AddMinutes(-60)` |
| Descendant search depth | 3 levels | `hooks/restore-context.sh` → `find ... -maxdepth 3`; `hooks/restore-context.ps1` → `$depth -le 3` |
| Two sessions clearing in the same directory | last writer wins (documented trade-off: after `/clear` the directory is the only stable handle) | by design; use distinct working directories if this bites |
| Two sessions refreshing in the same directory (`/context-refresh`, the mod) | no clash: the mod names one snapshot file per session (`context_snapshot_<cwd>.s-<session id>.md`), since a refresh keeps the session id | — |
| Automatic `/context-refresh` | when a turn ends at 90% context or more | `CTX_AUTO_REFRESH_THRESHOLD` in `~/.claude/hooks/ctx-config.sh`; fallback `DEFAULT_AUTO_PERCENT` in `mods/context-refresh/hooks/register.ts` |
| Notes to Claude inside a turn | from 80%, and firmly from 90% | `CTX_HIGH_THRESHOLD` in `~/.claude/hooks/ctx-config.sh` for the first; fallback `DEFAULT_NOTE_PERCENT`, and `URGENT_PERCENT` for the second, in `mods/context-refresh/hooks/register.ts` |
| Refresh of an idle conversation | off; when on, 55 minutes after a turn that ended at the set size or more | `CTX_IDLE_REFRESH_TOKENS` in `~/.claude/hooks/ctx-config.sh`; `IDLE_MS` and `CACHE_LIFE_MS` in `mods/context-refresh/hooks/register.ts` |

---

## 日本語

### skills-context-continuity

![リフレッシュの前と後：1 回に送る量が 818,480 トークンから 104,070 トークンになった](docs/before-after.png)

> コンテキストのスナップショット保存・クリア・復元 — Claude Code のセッション継続をシームレスに

スキルと、それを自動化するフック、追加の mod のセットです：

- **`context-snapshot-clear`** — コンテキスト使用率が高くなったら、セッション状態の完全なスナップショット（ユーザーの言葉のままのゴール・決定事項・書きかけコード・エラー verbatim・実行可能な次アクション）を保存して `/clear`。git の状態（`status` / `diff` / `diff --cached`）はシェルのリダイレクトで `.git.txt` サイドカーへ全量退避 — ディスク上に既にあるものをモデルが再出力しないため、スナップショット作成が高速です。
- **`context-restore`** — `/clear` 後（または同じディレクトリでの新セッション）にスナップショットを読み戻し、ゴールを報告して作業を再開し、スナップショットとサイドカーを削除します。
- **`hooks/`** — `snapshot-path.sh`（スナップショットパスの単一情報源）と `restore-context.sh`（`UserPromptSubmit` フック。新鮮なスナップショットを自動注入するので、復元に手作業ゼロ）。Windows 用に PowerShell 版の `snapshot-path.ps1` / `restore-context.ps1` もあります。
- **`mods/context-refresh`**（試験的）— `/context-refresh` を足すプラグイン（mod と、スキルの `context-snapshot-refresh`・`context-restore`）：同じスナップショットを取ったうえで、`/clear` の代わりに mod が会話をその場で空にします。session id が変わらないので、`/resume` でも1つのセッションのままです。そのあと mod が `context-restore` を自動で起動します。ターン終了時にコンテキストが 90% 以上なら、この一連の流れを自動で実行します。長いターンの途中でも、80% を超えたら「先にリフレッシュして」と Claude に知らせます。詳しくは [/context-refresh](#context-refreshsession-id-を維持) を参照。

#### 新しい版の通知を受け取る

新しい版は [GitHub の Releases](https://github.com/torifo/skills-context-continuity/releases) として公開し、変わった点を書き添えます。

1. リポジトリのページで **Watch → Custom → Releases → Apply** を選びます。
2. 以後、リリースが公開されるたびに GitHub から通知（メールと GitHub の通知欄）が届きます。ふつうの push では通知されません。
3. `/context-refresh` のプラグインは `claude plugin update context-refresh@torifo-context` で更新します。コピーして入れた部分は、「インストール」のコマンドをもう一度実行します（`~/.claude` の下の写しを上書きします）。そのあと Claude Code を再起動します。プラグインの版は `claude plugin list` で確かめられます。

#### なぜ cwd キーなのか

`/clear` は session_id を作り直すため、session_id をキーにすると clear した瞬間にスナップショットが迷子になります。そこで **作業ディレクトリ**をキーにしたパス（`~/.claude/context_snapshot_<エンコード済みcwd>.md`）を使います — clear を生き延びる唯一のハンドルです。完全一致がない場合、フックはディレクトリ**階層**を探索します（親方向、および3階層までの子方向。実ファイルシステムと突合してから採用するので、紛らわしい兄弟ディレクトリを誤マッチしません）。新鮮な候補が1つなら自動注入、複数なら推測せず一覧を提示して指示を待ちます。

#### インストール

ここの手順で入るのは `/clear` を使う版です。`/context-refresh` はプラグインなので、この手順は要りません（[入れ方](#context-refresh-のインストール)）。

```bash
rm -rf /tmp/skills-context-continuity
git clone https://github.com/torifo/skills-context-continuity /tmp/skills-context-continuity
mkdir -p ~/.claude/skills ~/.claude/hooks
cp -r /tmp/skills-context-continuity/context-snapshot-clear /tmp/skills-context-continuity/mods/context-refresh/skills/context-restore ~/.claude/skills/
cp /tmp/skills-context-continuity/hooks/snapshot-path.sh /tmp/skills-context-continuity/hooks/restore-context.sh ~/.claude/hooks/
```

フック登録：`hooks/settings.example.json` の `UserPromptSubmit` エントリを `~/.claude/settings.json` にマージしてください。フックなしでもスキル自体は動きます（復元手順を手動で実行する形になります）。

#### Windows

| 環境 | インストール | フック登録 |
|---|---|---|
| WSL | 上の bash の手順を WSL の中で実行 | `hooks/settings.example.json` |
| Windows（Git for Windows の有無は問わない） | 下の PowerShell の手順 | `hooks/settings.windows.example.json` |

```powershell
Remove-Item -Recurse -Force "$env:TEMP\skills-context-continuity" -ErrorAction SilentlyContinue
git clone https://github.com/torifo/skills-context-continuity "$env:TEMP\skills-context-continuity"
$src = "$env:TEMP\skills-context-continuity"
# git が無い場合は ZIP で:
#   Invoke-WebRequest https://github.com/torifo/skills-context-continuity/archive/refs/heads/main.zip -OutFile "$env:TEMP\scc.zip"
#   Expand-Archive -Force "$env:TEMP\scc.zip" "$env:TEMP"; $src = "$env:TEMP\skills-context-continuity-main"
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\skills", "$env:USERPROFILE\.claude\hooks" | Out-Null
Copy-Item -Recurse -Force "$src\context-snapshot-clear", "$src\mods\context-refresh\skills\context-restore" "$env:USERPROFILE\.claude\skills\"
Copy-Item -Force "$src\hooks\*.ps1", "$src\hooks\*.sh" "$env:USERPROFILE\.claude\hooks\"
```

続けて `hooks/settings.windows.example.json` の内容を `%USERPROFILE%\.claude\settings.json` にマージしてください。フックは PowerShell で動くので（`"shell": "powershell"`）、Git for Windows が無くても動きます。`.sh` と `.ps1` は同じファイル名を作るので、Claude が Git Bash と PowerShell のどちらでスナップショットを保存しても、フックは見つけられます。PowerShell 版は Windows PowerShell 5.1 と PowerShell 7 のどちらでも動くように書いてあります（動作確認は PowerShell 7 のみ）。プロンプトを送るたびに、PowerShell の起動時間（0.5 秒ほど）がかかります。

#### 使い方

```
コンテキスト75%超えたのでスナップショットしてクリアして
```

`/clear` 後は何かプロンプトを送るだけ — フックがスナップショットを自動注入し、`context-restore` が「次のアクション」から再開します。

#### /context-refresh（session id を維持）

試験的な機能です。mod のテスト（`claude plugin test mods/context-refresh`）に加えて、実際のデスクトップアプリのセッションでも確認しました。2026-12-22〜23 の 14 回では、次に送る量が 47 万〜82 万トークンから 10 万〜13 万トークンになりました。新しいセッションとほぼ同じ大きさです（システムプロンプト・ツール・CLAUDE.md を含む）。session id は変わらず、空にするのにかかるのは 21ms でした。

`/clear` は新しいセッションを始めるので、それ以前の会話は `/resume` で別の項目になります。`/context-refresh` は同じセッションのまま、コンテキストをほぼ空にします：

1. Claude が mod のツール `mcp__context-refresh__refresh` を呼びます。普通の言葉で頼んだときのほか、`/context-refresh` や 90% の自動実行では mod が「ツールを呼んで」と頼みます。ツールを呼んだそのターンで `context-snapshot-clear` と同じスナップショットと `.git.txt` を書き、ターンを終えます。その間にほかのターン（バックグラウンドの Monitor の通知、あなたの次の発言など）が終わっても無視します。
2. ターンが終わると、mod は `~/.claude` から今回の実行中に書かれたスナップショットを更新時刻で探します。ファイル名を予測しないので、Claude のシェルが書く前に `cd` していても見つかります。ほかのセッションが自分用に名前を付けたファイル（`.s-<そのセッションの id>.md`）は取りません。複数あれば、今のディレクトリ、プロジェクトのルートの順に選びます。
3. 空にする前に、mod がスナップショットの末尾に付録を足します。会話から機械的に抜き出したもので、あなたの発言の原文（1件500字まで）、リフレッシュ直前の Claude の最後の返事（4,000字まで。戻って最初に言うことは、これへの返事かもしれないため）、Edit・Write・NotebookEdit で編集したファイル（Bash やスクリプトで書き換えたものは出ないので、付録に記録ファイルを検索するよう書いてあります）、会話に出た URL、セッションの会話記録ファイルのパスです。判断で書くスナップショットはこうしたものを落とすことがあり、実際の実行では公開済みのページ2件と Slack のスレッドが抜けました。付録を作れなかったときは、書かれたスナップショットのままリフレッシュを続けます。
4. mod が `/compact` を起動し、その compact に自分で答えて会話をマーカー1行だけにします。要約は作りません。1行残すのは、メッセージが0件になる compact をエンジンが受け付けないためです。
5. mod が `context-restore` を起動するプロンプトを、会話記録ファイルのパスを添えて送ります。プロンプトにスナップショットのパスを書き、Claude がそのファイルを読みます（`restore-context.sh` はフォルダで探すので、セッション用のファイルは注入しません）。再開のプロンプトが始まらなかったときは、止まった知らせに、復元に使うファイルが書いてあります。会話は空になっても会話記録の `.jsonl` には全部残っているので、スナップショットにも付録にも無いことは、`context-restore` があなたに聞く前にそこを検索します。プロンプトには、スナップショットを書いている間に届いたあなたの発言も載ります（無ければ「無い」と書くので、Claude が会話記録を探し直さずに済みます）。ほかのセッションやサブエージェントからの知らせは、あなたの発言ではないと書いて分けます。

普通の言葉で頼むこともできます（「コンテキストリフレッシュして」や、略して「コンリフ」など）。mod が `mcp__context-refresh__refresh` というツールを登録しており、Claude はまずそれを呼び、同じターンでスナップショットを書きます。残りは mod が進めます。ターンが普通に終わった時点でコンテキストが 90% 以上なら、自動で始まります。

大きな会話を放置したときに、リフレッシュさせることもできます。サブスクリプションではプロンプトのキャッシュが 1 時間で切れ、そのあとに戻ると会話全体を、読むときの 40 倍ほどの値段で書き直します。会話が大きいほど高くつきます。`~/.claude/hooks/ctx-config.sh` に `CTX_IDLE_REFRESH_TOKENS=500000` と書くと、50 万トークン以上でターンが終わったときに 55 分待ちます。その間に新しいターンが始まらず、サブエージェントも動いていなければ、キャッシュが切れる前にリフレッシュします。戻ったときには小さい会話になっています。この復元は報告してあなたを待ちます。待っていた件の状態（予約・公開・CI など）を読んで報告に入れることはありますが、ほかの作業は始めません。待ちはエンジンが mod を読み直しても引き継ぎ、59 分を過ぎたら捨てます。キャッシュが切れるまで眠っていたコンピューターが、無駄にリフレッシュすることはありません。書かなければ動きません。実際に 6 日使ったところ、57 回とも復元まで終わり、1 回を除いて 40〜130 秒でした。

90% 未満で始まったターンでも、終わる前にウィンドウがいっぱいになることがあります。実際に、72% で始まった 1 つのターンがツール呼び出し 142 回で 98% まで増え、ターン終了時の判定が一度も動きませんでした。そこで mod は、本体の会話のツール呼び出しのたびにコンテキスト量を見て、決めた量を超えたらそのツールの結果に知らせを足します。知らせは Claude が読むもので、画面には出ません。

| 量 | Claude への知らせ |
|---|---|
| 80% 以上 | この依頼の残りを見積もる。長い（ツール呼び出しがあと 15 回以上、大きなファイルや長い出力を扱う、サブエージェントの結果を待つ）なら、いまの手順を区切りまで終えてツールを呼ぶ。短ければそのまま終える。 |
| 90% 以上 | いまの手順だけ終えたら、ほかより先にツールを呼ぶ。これ以上進むと、スナップショットを書く余裕がなくなる。 |

それぞれ 1 つのターンに 1 回だけ出すので、80% 以上で始まったターンでは最初のツール呼び出しで聞きます。サブエージェントのツール呼び出しと、リフレッシュの実行中には出しません。スナップショットには依頼の残りを次のアクションとして書き、復元のターンがそこから続けます。ツールを呼ぶかどうかは Claude の判断です。知らせは頼むだけで、ターンを止めはしません。

##### /context-refresh のインストール

ターミナルのセッションで（Claude Code 2.1.287 以降）：

```text
/plugin install context-refresh --marketplace torifo/skills-context-continuity
```

シェルから入れる場合（Claude Code 2.1.292 以降。古ければ `claude update`）。同じパソコンのデスクトップアプリと VS Code でも使えるようになります：

```bash
claude plugin install context-refresh --marketplace torifo/skills-context-continuity
```

続けて `~/.claude/settings.json` に自動 compact を止める設定を足し（プラグインからは設定できません）、新しいセッションを始めます：

```json
{ "env": { "DISABLE_AUTO_COMPACT": "1" } }
```

スナップショットの保存先は、Claude Code が守っている `~/.claude` です。auto モードでは、聞かれずに保存されます。default と acceptEdits のモードでは、書く前に許可を聞かれます。許可ルールを書いても省けないので、自動で始まったリフレッシュは、答えるまでそこで待ちます。`dontAsk` モードでは保存が拒否され、リフレッシュは止まります。

macOS・Linux・ネイティブ Windows と、ターミナルで使う WSL で動きます（デスクトップアプリの WSL セッションは、プラグインを読み込みません）。mod は Claude Code の中で動き、ほかのプログラムを起動しません。Windows では `snapshot-path.ps1` と同じく `USERPROFILE` と `C:/…` 形式のパスを使います。Windows は Windows 形式のパスでの mod のテストで確認しており、実機ではまだ試していません。

**コピーして入れていた場合（0.4.6 以前）** は、その写しを外してください。残っていると、何も表示されないまま写しのほうが使われ、プラグインを更新しても反映されません。`~/.claude/settings.json` の `CLAUDE_CODE_PLUGIN_DIRS` から `~/.claude/mods/context-refresh` を外し、`~/.claude/mods/context-refresh` と `~/.claude/skills/context-snapshot-refresh` を消します。`/clear` を使う版も使っているなら、`~/.claude/skills/context-restore` は残します。

`DISABLE_AUTO_COMPACT` は Claude Code の自動 compact だけを止めます。最近のバージョン（2.1.309 で確認）は要約を裏で先に作っておき、1M のうち 73〜79% ほどで会話を差し替えます。これを止めないと、mod の 90% に届く前に会話が要約に置き換わり、リフレッシュが動きません。`DISABLE_COMPACT` は使わないでください。手動の `/compact` と、mod が会話を空にするのに使う compact まで止まります。自動 compact を止めると、1つのターンが上限まで進むのを抑えるのは、mod が 80% と 90% で出す知らせだけになります。知らせは Claude に頼むもので、強制はしません。それでもいっぱいになったら、手動で `/compact` してください。

この設定はセッションのプロセスが起動するときに読まれます。設定を足す前から動いているセッション（長く開いたままのデスクトップアプリのセッションなど）には入りません。プロセスを起動し直してセッションを開き直してください。デスクトップアプリなら ⌘Q で終了してそのセッションを開き直し、ターミナルなら終了して `claude --resume <session id>` を実行します。session id はそのままで、プラグインも読み込まれます。入っていれば、`claude plugin list` に `context-refresh@torifo-context` が有効と出ます。

mod が入っていないセッションでリフレッシュを頼むと、`context-snapshot-refresh` はスナップショットを書かずに、再起動するよう案内します。書いてしまうと次のプロンプトで先に注入され、リフレッシュと復元が混ざるためです。

必要なら足せる設定です（同梱していません）：

- `~/.claude/hooks/ctx-config.sh` があれば読みます。`CTX_AUTO_REFRESH_THRESHOLD` で自動起動の 90% を、`CTX_HIGH_THRESHOLD` でターンの途中の知らせが始まる 80% を変えられます。`CTX_IDLE_REFRESH_TOKENS` を書くと、その大きさ以上の会話を放置したときのリフレッシュが動きます（無いか 0 なら動きません）。
- `~/.claude/settings.json` の `Notification` フックに、matcher を `plugin_notification` にして足すと、mod の通知を `title` と `message` で受け取り、好きな形でデスクトップに出せます。通知するのは、90% の自動実行の開始・完了と、途中で止まったとき（手動・放置でも）です。放置のリフレッシュは、始まりと終わりを知らせません。デスクトップアプリでは、このフックにだけ届きます。0.5.0 までは `~/.claude/hooks/ctx-notify-send.sh` を呼んでいましたが、いまは呼びません。

mod の直近 300 件の判断は、セッションごとに `~/.claude/context-refresh-<セッション>.log` に残ります。理由が分からず止まったときに読みます。

#### 調整ポイント（デフォルトは意図的な設計です — 変えたい場合はここ）

| 挙動 | デフォルト | 変更箇所 |
|---|---|---|
| スナップショットの鮮度ウィンドウ | 60分（それより古いと自動注入されない。手動 `Read` は可能） | `hooks/restore-context.sh` → `is_fresh()`（`-mmin -60`）／`hooks/restore-context.ps1` → `AddMinutes(-60)` |
| 子ディレクトリ探索の深さ | 3階層 | `hooks/restore-context.sh` → `find ... -maxdepth 3`／`hooks/restore-context.ps1` → `$depth -le 3` |
| 同一ディレクトリで2セッションが clear した場合 | 後勝ち（`/clear` 後はディレクトリが唯一の安定ハンドル、という設計上のトレードオフ） | 仕様。困る場合は作業ディレクトリを分ける |
| 同一ディレクトリで2セッションが refresh した場合（`/context-refresh`、mod） | ぶつからない：refresh は session id が変わらないので、mod がセッションごとのファイル名（`context_snapshot_<cwd>.s-<session id>.md`）を指定する | — |
| `/context-refresh` の自動起動 | ターン終了時にコンテキスト 90% 以上 | `~/.claude/hooks/ctx-config.sh` の `CTX_AUTO_REFRESH_THRESHOLD`。無い場合は `mods/context-refresh/hooks/register.ts` の `DEFAULT_AUTO_PERCENT` |
| ターンの途中の Claude への知らせ | 80% から。90% からは強めに | 1 つ目は `~/.claude/hooks/ctx-config.sh` の `CTX_HIGH_THRESHOLD`。無い場合の `DEFAULT_NOTE_PERCENT` と、2 つ目の `URGENT_PERCENT` は `mods/context-refresh/hooks/register.ts` |
| 放置した会話のリフレッシュ | 動かない。動かすと、決めた大きさ以上で終わったターンから 55 分後 | `~/.claude/hooks/ctx-config.sh` の `CTX_IDLE_REFRESH_TOKENS`。`IDLE_MS` と `CACHE_LIFE_MS` は `mods/context-refresh/hooks/register.ts` |

---

## License / ライセンス

[MIT](LICENSE) © 2026 torifo
