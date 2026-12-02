# ModelManager

**Think big, run small.** A Claude Code plugin that lets a strong model do the thinking and hands the
execution to the cheapest model that is good enough - and shows you what that saved.

> Community project, not affiliated with or endorsed by Anthropic.
>
> Status: **0.3.0, early.** First live runs done; savings figures are estimates.

[Deutsche Fassung](README.de.md)

## What it does

- **Routing rules in the system prompt.** Every task is classified before work starts:
  K0 lookup, K1 mechanical, K2 execute a plan, K3 plan/design/diagnose, K4 security and other high-stakes work.
- **Five subagents with fixed models:** `k0-lookup` (haiku), `k1-mechanical` (haiku), `k2-execute` (sonnet),
  `k4-review` (opus, second opinion), `planner` (opus, mode B).
- **Downgrades oversized calls.** A call that asks for Fable or Opus for lookup or mechanical work is rewritten
  to the model its class needs, and you are told: `K0: fable -> haiku (...)`. It never switches up.
- **A row above the prompt:** how many agents run right now and on which model, plus today's downgrades and the hand-off rate: `delegated` is the share of today's tokens that ran in subagents, `cheap` the share on Haiku or Sonnet (cache reads count a tenth, as they are billed).
- **Context light:** the size of the conversation in the same row, yellow from 200k tokens, red from 400k with
  the hint to start a fresh session or `/compact` (`contextWarnK`, `contextAlertK`). After a pause every
  request reads the whole conversation again, so a large one gets expensive.
- **Cache clock:** `cache 3 min` while the prompt cache of the main conversation still holds, `cache cold`
  once it has run out. While it holds, the next prompt is cheap (`cacheClock` turns it off).
- **`/modelmanager`:** a settings window with all options and today's subagent count; Apply writes them to the plugin's settings.
- **`/modelmanager-stats`:** tokens per model, average run time, downgrades and the estimated saving.

## Modes

- **A - planner up front:** your session runs on a strong model and hands execution to cheap subagents.
- **B - cheap up front:** your session runs on a cheap model and calls `planner` for hard work.

Pick the mode in `/modelmanager` or in the plugin's settings (`/config`).

## Quota guard

The plugin reads your usage windows (5 hours, week) from each response at no extra cost and acts on the
fullest one. All thresholds are settings:

| From | What happens |
|---|---|
| 70 % (`warnAt`) | The row above the prompt turns to a warning and shows when the window resets. |
| 85 % (`saveAt`) | Save mode: Fable subagent calls run on Opus, and the main conversation steps down one model (Fable to Opus, Opus to Sonnet) - only at the start of a turn whose cache has gone cold anyway, so the switch costs nothing extra. |
| 95 % (`blockAgentsAt`) | New subagents are refused with a reason. Your own conversation goes on. |
| 98 % (`hardStopAt`) | Only with `hardStop` on (off by default): prompts are held. Meant for paid extra usage. |

`/modelmanager-stats unlock` lifts the pause and the hard stop for the session; `lock` restores them. The
plugin cannot see whether paid extra usage is enabled on your account; it only sees the windows.

## Savings are estimates

A saving compares a run with one that never happened. For each downgraded subagent the plugin prices its
tokens at the requested model and at the model that ran; the difference is the estimate.

The default prices are Anthropic's API list prices as of 2026-11-03 (USD per million tokens):

| Model | Input | Output | Cache read |
|---|---|---|---|
| Haiku 5.5 (prompts up to 100K) | 0.10 | 0.50 | 0.1x input (assumed) |
| Sonnet 5.5 | 2 | 10 | 0.10 |
| Opus 5.5 | 4 | 20 | 0.20 |
| Fable 5.2 | 8 | 40 | 0.20 |

Cache writes count at 1.25x the input price. On a subscription you do not pay per token; the prices are a
common yardstick, not your bill. Set your own with:

```
/modelmanager-stats price sonnet <input> <output> [cache read]
```

What the short hand-off brief saves (a small context instead of the whole conversation) is not counted at all.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install modelmanager --marketplace Nitrolaus/ModelManager
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with
`Nitrolaus/ModelManager`, then Add plugin.

## Privacy

Nothing leaves your machine. The plugin keeps numbers only (tokens, model, duration, status), never prompt
or file contents.

## Coding

Concept and specification by Sarevoc; code by Claude (Anthropic) following Sarevoc's design.

## License

MIT, see [LICENSE](LICENSE).
