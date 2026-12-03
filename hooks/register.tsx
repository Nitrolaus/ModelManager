// modelmanager: think big, run small.
//
// - prompt.compose  carries the routing rules into the system prompt (one stable section).
// - agent.spawn     rewrites an oversized subagent call to the model its task class needs.
// - turn.step       counts the tokens of every request, per model and per agent.
// - agent.report    closes an agent's record and books its saving.
// - ui.render       draws one row above the prompt: running agents and today's figures.
// - command.run     answers /modelmanager-stats and opens the settings dialog (/modelmanager).
// - ui.render Pane  draws that dialog; Apply writes the userConfig rows through $.config.set.

import type { Register } from 'claude-code'
import { update } from 'claude-code'
import type { ModelManagerMain, ModelManagerQuota, ModelManagerRunningAgent, ModelManagerSettings, ModelManagerToday } from '../types'
import {
  PLUGIN,
  DEFAULT_PRICES,
  PRICES_AS_OF,
  ZERO,
  addTokens,
  costUsd,
  decideSpawn,
  familyOf,
  policyText,
  share,
  weighted,
  type Family,
  type Price,
  type SpawnDecision,
  type Tokens,
} from './policy'

const RUNNING = { plugin: 'modelmanager', key: 'running' } as const
const TODAY = { plugin: 'modelmanager', key: 'today' } as const
const QUOTA = { plugin: 'modelmanager', key: 'quota' } as const
const MAIN = { plugin: 'modelmanager', key: 'main' } as const
const SETTINGS = { plugin: 'modelmanager', key: 'settings' } as const

const PANE_ID = 'settings'

// The dialog's fields, in the order drawn; each is a userConfig field of plugin.json.
type FieldKind = 'mode' | 'switch' | 'percent' | 'thousands' | 'language'
type Field = { name: string; kind: FieldKind; label: string; section: string; def: string }
const FIELDS: readonly Field[] = [
  { name: 'mode', kind: 'mode', label: 'Mode', section: 'Operation', def: 'A' },
  { name: 'downgradeSubagents', kind: 'switch', label: 'Downgrade subagents', section: 'Operation', def: 'on' },
  { name: 'warnAt', kind: 'percent', label: 'Warn at', section: 'Quota (%)', def: '70' },
  { name: 'saveAt', kind: 'percent', label: 'Save mode at', section: 'Quota (%)', def: '85' },
  { name: 'blockAgentsAt', kind: 'percent', label: 'No new subagents at', section: 'Quota (%)', def: '95' },
  { name: 'hardStop', kind: 'switch', label: 'Hard stop', section: 'Quota (%)', def: 'off' },
  { name: 'hardStopAt', kind: 'percent', label: 'Hard stop at', section: 'Quota (%)', def: '98' },
  { name: 'contextWarnK', kind: 'thousands', label: 'Context yellow at (k)', section: 'Display', def: '200' },
  { name: 'contextAlertK', kind: 'thousands', label: 'Context red at (k)', section: 'Display', def: '400' },
  { name: 'cacheClock', kind: 'switch', label: 'Cache clock', section: 'Display', def: 'on' },
  { name: 'language', kind: 'language', label: 'Language of the row', section: 'Display', def: 'en' },
]

type Lang = 'en' | 'de'

/** The row's words in both languages. Everything else (toasts, stats, dialog) stays English. */
const WORDS = {
  en: {
    now: 'Now  ',
    today: 'Today',
    more: (n: number) => `+${n} more`,
    noTasks: 'no tasks handed to cheaper models yet',
    tasks: (n: number) => `${n} task${n === 1 ? '' : 's'} handed to cheaper models`,
    work: (p: number) => `${p}% of the work`,
    cheaper: (p: number, model: string) => `~${p}% cheaper than all on ${model}`,
    cache: (m: number) => `next message cheap for ${m} min`,
    longChat: (k: number) => `Long chat (${k}k) - every new message rereads it; /compact or a fresh session saves tokens`,
    window: { five_hour: '5-hour limit', seven_day: 'weekly limit', spend_limit: 'spend limit' } as Record<string, string>,
    used: (name: string, p: number) => `${name} ${p}% used`,
    resets: (t: string) => ` (resets in ${t})`,
    save: (main: string | null) => ` - saving mode: smaller models${main ? `, this chat on ${main}` : ''}`,
    paused: ' - saving mode: smaller models, no new helpers',
    unlocked: ' - new helpers allowed again by you',
  },
  de: {
    now: 'Jetzt',
    today: 'Heute',
    more: (n: number) => `+${n} weitere`,
    noTasks: 'noch keine Aufgaben an günstigere Modelle',
    tasks: (n: number) => `${n} Aufgabe${n === 1 ? '' : 'n'} an günstigere Modelle`,
    work: (p: number) => `${p}% der Arbeit`,
    cheaper: (p: number, model: string) => `~${p}% günstiger als alles auf ${model}`,
    cache: (m: number) => `nächste Nachricht günstig noch ${m} min`,
    longChat: (k: number) => `Langes Gespräch (${k}k) - jede neue Nachricht liest es neu; /compact oder eine frische Sitzung spart Token`,
    window: { five_hour: '5-Stunden-Limit', seven_day: 'Wochenlimit', spend_limit: 'Ausgabenlimit' } as Record<string, string>,
    used: (name: string, p: number) => `${name} ${p}% verbraucht`,
    resets: (t: string) => ` (neu in ${t})`,
    save: (main: string | null) => ` - Sparmodus: kleinere Modelle${main ? `, dieses Gespräch auf ${main}` : ''}`,
    paused: ' - Sparmodus: kleinere Modelle, keine neuen Helfer',
    unlocked: ' - neue Helfer von dir wieder erlaubt',
  },
} as const

/** "Haiku" from "haiku" or a full model id. */
function modelName(model: string): string {
  const f = familyOf(model)
  if (f === 'other') return model
  return f.charAt(0).toUpperCase() + f.slice(1)
}

/** "1 h 12 min", "40 min" or "3 h"; empty when the time is unknown. */
function timeLeft(resetsAt: string | undefined, now: number): string {
  const t = resetsAt ? Date.parse(resetsAt) : NaN
  if (!Number.isFinite(t)) return ''
  const min = Math.max(0, Math.round((t - now) / 60000))
  if (min < 60) return `${min} min`
  if (min >= 300) return `${Math.round(min / 60)} h`
  return min % 60 === 0 ? `${min / 60} h` : `${Math.floor(min / 60)} h ${min % 60} min`
}

const MAX_TASK = 40
/** The agent's task as the call described it, cut to fit the row. */
function taskText(task: string | undefined): string {
  const t = (task ?? '').replace(/\s+/g, ' ').trim()
  return t.length > MAX_TASK ? `${t.slice(0, MAX_TASK - 3)}...` : t
}
const DEFAULT_DRAFT: Record<string, string> = Object.fromEntries(FIELDS.map((f) => [f.name, f.def]))

/** Types and checks a draft; the error names the field in the words the dialog shows. */
function checkDraft(draft: Record<string, string>): { values: Record<string, string | number | boolean> } | { error: string } {
  const values: Record<string, string | number | boolean> = {}
  for (const f of FIELDS) {
    const raw = (draft[f.name] ?? f.def).trim()
    if (f.kind === 'mode') values[f.name] = raw === 'B' ? 'B' : 'A'
    else if (f.kind === 'language') values[f.name] = raw === 'de' ? 'de' : 'en'
    else if (f.kind === 'switch') values[f.name] = raw === 'on'
    else {
      const n = Number(raw)
      const max = f.kind === 'percent' ? 100 : 1000
      if (!/^\d+$/.test(raw) || n < 1 || n > max) return { error: `${f.label}: a whole number from 1 to ${max}` }
      values[f.name] = n
    }
  }
  const v = (name: string) => Number(values[name])
  if (!(v('warnAt') <= v('saveAt') && v('saveAt') <= v('blockAgentsAt'))) return { error: 'Quota: warn <= save mode <= no new subagents' }
  if (!(v('contextWarnK') < v('contextAlertK'))) return { error: 'Context: yellow must be below red' }
  return { values }
}

const NO_QUOTA: ModelManagerQuota = { kind: '', percentUsed: 0, level: 0, mainOverride: null, unlocked: false }
const NO_MAIN: ModelManagerMain = { lastAt: 0, ttlMs: 300_000, tick: -1 }

/** Whole minutes the cache still holds, rounded up; -1 when cold or never written. */
function cacheMinutesLeft(main: ModelManagerMain, now: number): number {
  if (main.lastAt === 0) return -1
  const left = main.lastAt + main.ttlMs - now
  return left > 0 ? Math.ceil(left / 60_000) : -1
}

/** One model down for save mode; never below sonnet for the main conversation. */
function oneStepDown(f: Family): Family | null {
  if (f === 'fable') return 'opus'
  if (f === 'opus') return 'sonnet'
  return null
}

function num(v: unknown, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 && n <= 1000 ? n : fallback
}

function untilText(resetsAt: string | undefined, now: number): string {
  const t = resetsAt ? Date.parse(resetsAt) : NaN
  if (!Number.isFinite(t)) return ''
  const min = Math.max(0, Math.round((t - now) / 60000))
  return min < 120 ? ` (resets in ${min} min)` : ` (resets in ${Math.round(min / 60)} h)`
}

const WINDOW_NAME: Record<string, string> = { five_hour: '5h', seven_day: 'week', spend_limit: 'spend' }

type AgentRecord = {
  type: string
  requested: Family
  actual: Family
  cls?: string
  startedAt: number
  tokens: Tokens
  downgraded: boolean
}

type LogEntry = {
  at: number
  type: string
  cls?: string
  requested: Family
  model: Family
  status: string
  durationMs: number
  tokens: Tokens
  savedUsd: number | null
}

const MAX_LOG = 500

function localDay(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function emptyToday(day: string): ModelManagerToday {
  return { day, byModel: {}, downgrades: 0, savedUsd: 0, spentUsd: 0 }
}

function fromUsage(u: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }): Tokens {
  return {
    input: u.input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  }
}

export const register: Register = (on, options) => {
  const mode = String(options?.mode ?? 'A') === 'B' ? 'B' : 'A'
  const downgradeSubagents = options?.downgradeSubagents !== false
  const warnAt = num(options?.warnAt, 70)
  const saveAt = num(options?.saveAt, 85)
  const blockAgentsAt = num(options?.blockAgentsAt, 95)
  const hardStop = options?.hardStop === true
  const hardStopAt = num(options?.hardStopAt, 98)
  const contextWarn = num(options?.contextWarnK, 200) * 1000
  const contextAlert = num(options?.contextAlertK, 400) * 1000
  const cacheClock = options?.cacheClock !== false
  const lang: Lang = String(options?.language ?? 'en') === 'de' ? 'de' : 'en'
  const W = WORDS[lang]
  // The settings as this module runs them, in the dialog's words.
  const current: Record<string, string> = {
    mode,
    downgradeSubagents: downgradeSubagents ? 'on' : 'off',
    warnAt: String(warnAt),
    saveAt: String(saveAt),
    blockAgentsAt: String(blockAgentsAt),
    hardStop: hardStop ? 'on' : 'off',
    hardStopAt: String(hardStopAt),
    contextWarnK: String(contextWarn / 1000),
    contextAlertK: String(contextAlert / 1000),
    cacheClock: cacheClock ? 'on' : 'off',
    language: lang,
  }
  let clockStarted = false
  // Per-agent counters for the running session; lost on a hot reload, which only
  // costs the saving of agents that were running at that moment.
  const agents = new Map<string, AgentRecord>()
  function levelOf(pct: number): ModelManagerQuota['level'] {
    if (pct >= blockAgentsAt) return 3
    if (pct >= saveAt) return 2
    if (pct >= warnAt) return 1
    return 0
  }

  /** Pick the fullest usage window the last API response reported. */
  function quotaFrom(rateLimits: readonly { kind: string; percentUsed: number; resetsAt?: string }[], keep: ModelManagerQuota): ModelManagerQuota {
    let top: { kind: string; percentUsed: number; resetsAt?: string } | undefined
    for (const r of rateLimits) if (!top || r.percentUsed > top.percentUsed) top = r
    if (!top) return keep
    return { ...keep, kind: top.kind, percentUsed: top.percentUsed, resetsAt: top.resetsAt, level: levelOf(top.percentUsed) }
  }

  // The engine wants $ spelled out at each call site ($.store.get(...)), never passed
  // on as a value, so callers read the stored prices and hand over the result.
  function prices(stored: unknown): Record<Family, Price> {
    const own = (stored ?? {}) as Partial<Record<Family, Price>>
    return { ...DEFAULT_PRICES, ...own }
  }

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'modelmanager-stats',
      description: 'ModelManager: tokens per model, downgrades and estimated savings',
      argumentHint: '[today|all|price <family> <input> <output> [cacheRead]|unlock|lock|reset]',
    })
    await $.command.register({
      name: 'modelmanager',
      description: 'ModelManager: open the settings window',
    })
    return next(e)
  })

  // The rules ride in the system prompt as one stable section, after the cache
  // boundary: cheaper than adding text to every prompt.
  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    return {
      sections: [...result.sections, { id: `${PLUGIN}:policy`, text: policyText(mode), scope: 'session' as const }],
    }
  })

  on('agent.spawn', async ($, e, next) => {
    const { value: quota = NO_QUOTA } = await $.state.get(QUOTA)
    // Quota level 3: new subagents pause until the window resets or the user unlocks.
    if (quota.level >= 3 && !quota.unlocked) {
      const why = `${WINDOW_NAME[quota.kind] ?? quota.kind} at ${quota.percentUsed}%`
      return { deny: `ModelManager paused new subagents: ${why}. Do the step yourself, or '/modelmanager-stats unlock' to allow subagents again.` }
    }
    const decision: SpawnDecision = downgradeSubagents ? decideSpawn(e.subagentType, e.model, e.description) : {}
    const asked = familyOf(e.model ?? e.parentModel)
    // Save mode: no Fable for subagents, whatever their type.
    if (quota.level >= 2 && !decision.model && asked === 'fable') {
      decision.model = 'opus'
      decision.note = `save mode: fable -> opus (${e.description || e.subagentType})`
    }
    const result = await next(decision.model ? { ...e, model: decision.model } : e)
    if (result.deny !== undefined || !result.agentId) return result
    const now = await $.clock.now()
    const actual = familyOf(result.model)
    agents.set(result.agentId, {
      type: e.subagentType,
      requested: asked,
      actual,
      cls: decision.cls,
      startedAt: now,
      tokens: { ...ZERO },
      downgraded: Boolean(decision.model),
    })
    await update($, RUNNING, (running) => ({
      ...(running ?? {}),
      [result.agentId as string]: { model: actual, type: e.subagentType, startedAt: now, task: e.description } satisfies ModelManagerRunningAgent,
    }))
    if (actual === 'haiku' || actual === 'sonnet') {
      await update($, TODAY, (t) => {
        const today = t && t.day === localDay(now) ? t : emptyToday(localDay(now))
        return { ...today, cheapTasks: (today.cheapTasks ?? 0) + 1 }
      })
    }
    if (decision.note) {
      $.ui.toast(`ModelManager ${decision.note}`)
      await update($, TODAY, (t) => {
        const today = t && t.day === localDay(now) ? t : emptyToday(localDay(now))
        return { ...today, downgrades: today.downgrades + 1 }
      })
    }
    return result
  })

  on('turn.step', async function* ($, e, next) {
    let input = e
    if (!e.agentId) {
      // Main conversation. The held model is decided only at a turn's first step and
      // only while the cache is cold, so a switch never throws away a warm cache.
      const { value: quota = NO_QUOTA } = await $.state.get(QUOTA)
      const { value: main = NO_MAIN } = await $.state.get(MAIN)
      const now = await $.clock.now()
      const cold = main.lastAt === 0 || now - main.lastAt > main.ttlMs
      if (e.index === 0 && cold) {
        if (quota.level >= 2 && !quota.mainOverride) {
          const down = oneStepDown(familyOf(e.model))
          if (down) {
            await $.state.set(QUOTA, { ...quota, mainOverride: down })
            $.ui.toast(`ModelManager save mode: main conversation ${familyOf(e.model)} -> ${down} (cache was cold, no extra cost)`)
          }
        } else if (quota.level < 2 && quota.mainOverride) {
          await $.state.set(QUOTA, { ...quota, mainOverride: null })
          $.ui.toast('ModelManager: quota recovered, main conversation back on your model')
        }
      }
      const { value: held = NO_QUOTA } = await $.state.get(QUOTA)
      if (held.mainOverride) input = { ...e, model: held.mainOverride }
    }
    // The cache lifetime counts from the request's start, not its end.
    const sentAt = await $.clock.now()
    const result = yield* next(input)
    if (!e.agentId) {
      const { context, rateLimits } = await $.session.usage()
      const { value: main = NO_MAIN } = await $.state.get(MAIN)
      const ttlMs = result.usage ? ((result.usage.ephemeral_1h_input_tokens ?? 0) > 0 ? 3_600_000 : 300_000) : main.ttlMs
      const fresh: ModelManagerMain = {
        lastAt: sentAt,
        ttlMs,
        contextTokens: context.tokens ?? main.contextTokens,
        contextPercent: context.percent ?? main.contextPercent,
        tick: -1,
        // e.model is the model as asked for, before a save-mode hold: the user's choice.
        family: familyOf(e.model) === 'other' ? main.family : familyOf(e.model),
      }
      fresh.tick = cacheMinutesLeft(fresh, await $.clock.now())
      await $.state.set(MAIN, fresh)
      const { value: quota = NO_QUOTA } = await $.state.get(QUOTA)
      const q = quotaFrom(rateLimits, quota)
      if (q.percentUsed !== quota.percentUsed || q.level !== quota.level) await $.state.set(QUOTA, q)
    }
    if (!result.usage) return result
    const tokens = fromUsage(result.usage)
    const family = familyOf(result.usage.model)
    if (e.agentId) {
      const rec = agents.get(e.agentId)
      if (rec) rec.tokens = addTokens(rec.tokens, tokens)
    }
    const now = await $.clock.now()
    const price = prices(await $.store.get('prices'))[family]
    const cost = costUsd(tokens, price)
    await update($, TODAY, (t) => {
      const today = t && t.day === localDay(now) ? t : emptyToday(localDay(now))
      const before = today.byModel[family] ?? { ...ZERO }
      const src = today.bySource ?? { main: 0, sub: 0 }
      const w = weighted(tokens)
      return {
        ...today,
        byModel: { ...today.byModel, [family]: addTokens(before, tokens) },
        spentUsd: today.spentUsd + (cost ?? 0),
        bySource: e.agentId ? { ...src, sub: src.sub + w } : { ...src, main: src.main + w },
      }
    })
    return result
  })

  // Optional hard stop (off by default): hold prompts from hardStopAt on. The plugin's
  // own command always passes, so the user can never lock himself out.
  on('prompt.submit', async ($, e, next) => {
    if (!hardStop) return next(e)
    if (e.text.trimStart().startsWith('/modelmanager')) return next(e)
    const { value: quota = NO_QUOTA } = await $.state.get(QUOTA)
    if (quota.percentUsed >= hardStopAt && !quota.unlocked) {
      const name = WINDOW_NAME[quota.kind] ?? quota.kind
      return { drop: `ModelManager hard stop: ${name} at ${quota.percentUsed}%${untilText(quota.resetsAt, await $.clock.now())}. '/modelmanager-stats unlock' to go on.` }
    }
    return next(e)
  })

  on('agent.report', async ($, e, next) => {
    const result = await next(e)
    const rec = agents.get(e.agentId)
    agents.delete(e.agentId)
    await update($, RUNNING, (running) => {
      const rest = { ...(running ?? {}) }
      delete rest[e.agentId]
      return rest
    })
    if (!rec) return result
    const now = await $.clock.now()
    const p = prices(await $.store.get('prices'))
    let savedUsd: number | null = 0
    if (rec.downgraded) {
      const would = costUsd(rec.tokens, p[rec.requested])
      const did = costUsd(rec.tokens, p[rec.actual])
      savedUsd = would === null || did === null ? null : would - did
    }
    const entry: LogEntry = {
      at: now,
      type: rec.type,
      cls: rec.cls,
      requested: rec.requested,
      model: rec.actual,
      status: e.status,
      durationMs: now - rec.startedAt,
      tokens: rec.tokens,
      savedUsd,
    }
    const log = ((await $.store.get('log')) ?? []) as LogEntry[]
    await $.store.set('log', [...log, entry].slice(-MAX_LOG))
    if (rec.downgraded) {
      await update($, TODAY, (t) => {
        const today = t && t.day === localDay(now) ? t : emptyToday(localDay(now))
        const saved = today.savedUsd === null || savedUsd === null ? null : today.savedUsd + savedUsd
        return { ...today, savedUsd: saved }
      })
    }
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Cache clock: twice a minute, move the tick when the minutes left change, so the
    // row redraws while the cache runs down. Started here rather than at session.start,
    // because a reload (every change of a setting) stops the old module's timers and
    // runs no session.start; the row is drawn again right after every load.
    if (cacheClock && !clockStarted) {
      clockStarted = true
      $.clock.every(30_000, () => {
        void (async () => {
          const { value: main = NO_MAIN } = await $.state.get(MAIN)
          const left = cacheMinutesLeft(main, await $.clock.now())
          if (left !== main.tick) await $.state.set(MAIN, { ...main, tick: left })
        })()
      })
    }
    const { Box, Text } = $.ui.resolve(e)
    const { value: running = {} } = await $.state.get(RUNNING)
    const { value: today } = await $.state.get(TODAY)
    const { value: quota = NO_QUOTA } = await $.state.get(QUOTA)
    const { value: main = NO_MAIN } = await $.state.get(MAIN)
    const now = await $.clock.now()
    // Up to three lines in plain words, for people who never heard of tokens:
    //   Now    what the helpers are doing (only while some run)
    //   Today  what handing off brought today (always)
    //   a warning with its reason and what to do (only when needed)
    const HEAD = 'ModelManager  '
    const PAD = ' '.repeat(HEAD.length)

    // Now: each running helper with its task, as the call described it.
    const list = Object.values(running).sort((a, b) => a.startedAt - b.startedAt)
    const shown = list.slice(0, 3)
    const nowParts = shown.map((a) => ({ model: modelName(a.model), task: taskText(a.task) }))
    const moreText = list.length > shown.length ? ` · ${W.more(list.length - shown.length)}` : ''

    // Today: tasks on the cheap models, their share of the work (tokens weighted as billed,
    // cache reads a tenth), and the estimate against running it all on the user's model.
    const fresh = today && today.day === localDay(now) ? today : undefined
    const tasks = fresh?.cheapTasks ?? 0
    let workPct = 0
    let cheaperText = ''
    if (fresh) {
      let cheap = 0
      let total = 0
      for (const [fam, t] of Object.entries(fresh.byModel)) {
        const w = weighted(t)
        total += w
        if (fam === 'haiku' || fam === 'sonnet') cheap += w
      }
      workPct = share(cheap, total)
      const yard = familyOf(main.family)
      if (yard !== 'other') {
        const p = prices(await $.store.get('prices'))
        let did = 0
        let would = 0
        let known = true
        for (const [fam, t] of Object.entries(fresh.byModel)) {
          const a = costUsd(t, p[familyOf(fam)])
          const b = costUsd(t, p[yard])
          if (a === null || b === null) known = false
          else {
            did += a
            would += b
          }
        }
        const pct = known && would > 0 ? Math.round((1 - did / would) * 100) : 0
        if (pct > 0) cheaperText = W.cheaper(pct, modelName(yard))
      }
    }
    const left = cacheClock && main.lastAt > 0 ? cacheMinutesLeft(main, now) : -1
    const todayRest = [tasks > 0 ? W.tasks(tasks) : W.noTasks]
    const todayGood = [workPct > 0 ? W.work(workPct) : '', cheaperText].filter(Boolean).join(' · ')
    const cacheText = left > 0 ? W.cache(left) : ''

    // Warnings: quota first, then the size of the conversation.
    const warnings: { text: string; color: 'warning' | 'error' }[] = []
    if (quota.level >= 1) {
      const name = W.window[quota.kind] ?? quota.kind
      const t = timeLeft(quota.resetsAt, now)
      const state = quota.level >= 3 ? (quota.unlocked ? W.unlocked : W.paused) : quota.level >= 2 ? W.save(quota.mainOverride ? modelName(quota.mainOverride) : null) : ''
      warnings.push({ text: `${W.used(name, quota.percentUsed)}${t ? W.resets(t) : ''}${state}`, color: quota.level >= 2 ? 'error' : 'warning' })
    }
    if (main.contextTokens !== undefined && main.contextTokens >= contextWarn) {
      warnings.push({ text: W.longChat(Math.round(main.contextTokens / 1000)), color: main.contextTokens >= contextAlert ? 'error' : 'warning' })
    }

    return (
      <Box flexDirection="column">
        {nowParts.length > 0 ? (
          <Box>
            <Text dimColor>{HEAD}</Text>
            <Text bold>{`${W.now}  `}</Text>
            {nowParts.map((a, i) => (
              <Text key={`a${i}`}>
                <Text dimColor>{i > 0 ? ' · ' : ''}</Text>
                <Text color="suggestion">{a.model}</Text>
                <Text dimColor>{a.task ? `: ${a.task}` : ''}</Text>
              </Text>
            ))}
            {moreText ? <Text dimColor>{moreText}</Text> : null}
          </Box>
        ) : null}
        <Box>
          <Text dimColor>{nowParts.length > 0 ? PAD : HEAD}</Text>
          <Text bold>{`${W.today}  `}</Text>
          <Text dimColor>{todayRest.join(' · ')}</Text>
          {todayGood ? <Text color="success">{` · ${todayGood}`}</Text> : null}
          {cacheText ? <Text dimColor>{` · ${cacheText}`}</Text> : null}
        </Box>
        {warnings.map((w, i) => (
          <Box key={`w${i}`}>
            <Text dimColor>{PAD}</Text>
            <Text color={w.color}>{w.text}</Text>
          </Box>
        ))}
      </Box>
    )
  })

  on('command.run', { command: 'modelmanager-stats' }, async ($, e) => {
    const args = e.args.trim().split(/\s+/).filter(Boolean)
    if (args[0] === 'price') {
      const fam = familyOf(args[1])
      const input = Number(args[2])
      const output = Number(args[3])
      const cacheRead = args[4] === undefined ? undefined : Number(args[4])
      if (fam === 'other' || !Number.isFinite(input) || !Number.isFinite(output) || (cacheRead !== undefined && !Number.isFinite(cacheRead))) {
        return { text: `Usage: /modelmanager-stats price <haiku|sonnet|opus|fable> <USD per Mtok input> <USD per Mtok output> [cache read]. Defaults are API list prices of ${PRICES_AS_OF}.` }
      }
      const own = ((await $.store.get('prices')) ?? {}) as Record<string, Price>
      const price: Price = cacheRead === undefined ? { input, output } : { input, output, cacheRead }
      await $.store.set('prices', { ...own, [fam]: price })
      return { text: `Price for ${fam} set: $${input} input, $${output} output${cacheRead === undefined ? '' : `, $${cacheRead} cache read`} per million tokens.` }
    }
    if (args[0] === 'unlock' || args[0] === 'lock') {
      const { value: quota = NO_QUOTA } = await $.state.get(QUOTA)
      await $.state.set(QUOTA, { ...quota, unlocked: args[0] === 'unlock' })
      return {
        text:
          args[0] === 'unlock'
            ? 'Unlocked for this session: subagents and prompts run again whatever the quota. Save mode still applies.'
            : 'Locked again: quota pause and hard stop apply.',
      }
    }
    if (args[0] === 'reset') {
      await $.store.set('log', [])
      return { text: 'Statistics cleared. Prices are kept.' }
    }
    const log = ((await $.store.get('log')) ?? []) as LogEntry[]
    const now = await $.clock.now()
    const day = localDay(now)
    const rows = args[0] === 'all' ? log : log.filter((x) => localDay(x.at) === day)
    const p = prices(await $.store.get('prices'))
    const byModel = new Map<Family, { n: number; tokens: Tokens; ms: number }>()
    let saved = 0
    let savedUnknown = 0
    let downgraded = 0
    for (const r of rows) {
      const b = byModel.get(r.model) ?? { n: 0, tokens: { ...ZERO }, ms: 0 }
      byModel.set(r.model, { n: b.n + 1, tokens: addTokens(b.tokens, r.tokens), ms: b.ms + r.durationMs })
      if (r.requested !== r.model) {
        downgraded++
        if (r.savedUsd === null) savedUnknown++
        else saved += r.savedUsd
      }
    }
    const lines = [`ModelManager, ${args[0] === 'all' ? 'all recorded' : day}: ${rows.length} subagent runs`]
    for (const [fam, b] of byModel) {
      const total = b.tokens.input + b.tokens.output + b.tokens.cacheRead + b.tokens.cacheWrite
      const cost = costUsd(b.tokens, p[fam])
      const avgS = b.n > 0 ? (b.ms / b.n / 1000).toFixed(1) : '-'
      lines.push(`  ${fam}: ${b.n} runs, ${total.toLocaleString('en')} tokens, avg ${avgS} s${cost === null ? '' : `, ~$${cost.toFixed(2)}`}`)
    }
    lines.push(`  downgraded: ${downgraded}, estimated saving ~$${saved.toFixed(2)}${savedUnknown ? ` (+${savedUnknown} without price)` : ''}`)
    lines.push(`Savings are estimates: tokens of the run priced at the requested model minus the model that ran (API list prices of ${PRICES_AS_OF} unless you set your own).`)
    return { text: lines.join('\n') }
  })

  // /modelmanager: the settings window, a dialog (focus, Esc closes, toasts wait).
  on('command.run', { command: 'modelmanager' }, async ($, e) => {
    await $.state.set(SETTINGS, { draft: { ...current }, message: '' })
    const opened = await $.ui.open({ id: PANE_ID, title: 'ModelManager', focus: true, closeOnEscape: true, holdToasts: true, rows: 23 })
    if (!opened.isPlaced) return { text: `ModelManager: the settings window did not open (${opened.reason}). The same settings are in /config.` }
    return {}
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE_ID) return next(e)
    const { Box, Text, Select, Input, Button } = $.ui.resolve(e)
    const { value: s = { draft: { ...current }, message: '' } satisfies ModelManagerSettings } = await $.state.get(SETTINGS)
    const draft = { ...DEFAULT_DRAFT, ...s.draft }

    // Today's subagents from the log: count per model and how many were downgraded.
    const log = ((await $.store.get('log')) ?? []) as LogEntry[]
    const day = localDay(await $.clock.now())
    const todays = log.filter((x) => localDay(x.at) === day)
    const perModel = new Map<string, number>()
    for (const r of todays) perModel.set(r.model, (perModel.get(r.model) ?? 0) + 1)
    const down = todays.filter((r) => r.requested !== r.model).length
    const statText =
      todays.length === 0
        ? 'today: no subagents yet'
        : `today: ${todays.length} subagent${todays.length === 1 ? '' : 's'} - ${[...perModel].map(([m, n]) => `${m} ${n}`).join(', ')} - ${down} downgraded`

    const sections: string[] = []
    for (const f of FIELDS) if (!sections.includes(f.section)) sections.push(f.section)

    return (
      <Box flexDirection="column">
        {sections.map((sec) => (
          <Box key={sec} flexDirection="column">
            <Text dimColor>{sec}</Text>
            {FIELDS.filter((f) => f.section === sec).map((f) =>
              f.kind === 'mode' || f.kind === 'switch' || f.kind === 'language' ? (
                <Select
                  key={f.name}
                  label={f.label}
                  value={draft[f.name]}
                  options={
                    f.kind === 'mode'
                      ? [
                          { value: 'A', label: 'A - main plans, subagents execute' },
                          { value: 'B', label: 'B - cheap main, planner for hard work' },
                        ]
                      : f.kind === 'language'
                        ? [
                            { value: 'en', label: 'English' },
                            { value: 'de', label: 'Deutsch' },
                          ]
                        : [
                          { value: 'on', label: 'on' },
                          { value: 'off', label: 'off' },
                        ]
                  }
                  onSelect={(v) => {
                    void update($, SETTINGS, (old) => ({ draft: { ...(old?.draft ?? current), [f.name]: v }, message: '' }))
                  }}
                />
              ) : (
                <Input
                  key={f.name}
                  label={f.label}
                  value={draft[f.name]}
                  onInput={(v) => {
                    void update($, SETTINGS, (old) => ({ draft: { ...(old?.draft ?? current), [f.name]: v }, message: '' }))
                  }}
                  onSubmit={(v) => {
                    void update($, SETTINGS, (old) => ({ draft: { ...(old?.draft ?? current), [f.name]: v }, message: '' }))
                  }}
                />
              ),
            )}
          </Box>
        ))}
        <Text dimColor>{statText}</Text>
        {s.message ? <Text color="warning">{s.message}</Text> : null}
        <Box>
          <Button
            key="defaults"
            label="Defaults"
            onPress={() => {
              void $.state.set(SETTINGS, { draft: { ...DEFAULT_DRAFT }, message: 'Defaults filled in; Apply saves them.' })
            }}
          />
          <Button
            key="apply"
            label="Apply"
            variant="primary"
            onPress={() => {
              void (async () => {
                const { value: now = { draft: { ...current }, message: '' } } = await $.state.get(SETTINGS)
                const checked = checkDraft({ ...DEFAULT_DRAFT, ...now.draft })
                if ('error' in checked) {
                  await $.state.set(SETTINGS, { ...now, message: checked.error })
                  return
                }
                const changed = FIELDS.filter((f) => String(checked.values[f.name] === true ? 'on' : checked.values[f.name] === false ? 'off' : checked.values[f.name]) !== current[f.name])
                if (changed.length === 0) {
                  await $.ui.close({ id: PANE_ID })
                  return
                }
                // Each written row reloads the module; this press runs on in the old one
                // until it settles, so every row is written in one go.
                const rows = await $.config.list()
                const denied: string[] = []
                for (const f of changed) {
                  const row = rows.find((r) => r.key === `${PLUGIN}.${f.name}`) ?? rows.find((r) => r.key.startsWith(PLUGIN) && r.key.endsWith(`.${f.name}`))
                  if (!row) {
                    denied.push(`${f.label}: no settings row found`)
                    continue
                  }
                  const result = await $.config.set({ key: row.key, value: checked.values[f.name] ?? f.def })
                  if ('deny' in result && result.deny) denied.push(`${f.label}: ${result.deny}`)
                }
                if (denied.length > 0) {
                  await $.state.set(SETTINGS, { ...now, message: denied.join('; ') })
                  return
                }
                await $.ui.close({ id: PANE_ID })
                $.ui.toast(`ModelManager: ${changed.length} setting${changed.length === 1 ? '' : 's'} saved`)
              })()
            }}
          />
        </Box>
      </Box>
    )
  })
}
