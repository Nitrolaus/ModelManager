// Contract of the values modelmanager keeps in $.state for the session.

export type ModelManagerRunningAgent = {
  /** Model the agent runs on, alias or id as the spawn resolved it. */
  model: string
  /** Subagent type, e.g. "Explore" or "modelmanager:k2-execute". */
  type: string
  /** Start time, $.clock.now() milliseconds. */
  startedAt: number
  /** The call's short description, shown in the row while the agent runs; never logged. */
  task?: string
}

export type ModelManagerTokens = {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
}

export type ModelManagerToday = {
  /** Local date, YYYY-MM-DD. */
  day: string
  /** Tokens per model family (haiku, sonnet, opus, fable, other). */
  byModel: Record<string, ModelManagerTokens>
  /** Subagent calls rewritten to a smaller model. */
  downgrades: number
  /** Estimated saving in US dollars at the configured prices; null while a needed price is unknown. */
  savedUsd: number | null
  /** Cost of the same work at the configured prices, for the percentage. */
  spentUsd: number
  /** Weighted tokens (cache reads at a tenth) of the main conversation and of subagents; absent in state from before 0.3.0. */
  bySource?: { main: number; sub: number }
  /** Subagents started today on Haiku or Sonnet; absent in state from before 0.4.0. */
  cheapTasks?: number
}

export type ModelManagerQuota = {
  /** The fullest usage window: five_hour, seven_day or a gateway's spend_limit. */
  kind: string
  /** Its share used, 0 to 100 (past 100 on an exceeded spend limit). */
  percentUsed: number
  /** When it resets, ISO 8601, if reported. */
  resetsAt?: string
  /** 0 normal, 1 warn, 2 save mode, 3 new subagents paused. */
  level: 0 | 1 | 2 | 3
  /** Model the main conversation is held on in save mode; null when it runs as the user chose. */
  mainOverride: string | null
  /** Set by '/modelmanager-stats unlock': pause and hard stop lifted for this session. */
  unlocked: boolean
}

export type ModelManagerMain = {
  /** Start of the main conversation's last request, $.clock.now() ms: the cache lifetime counts from here. 0 before the first. */
  lastAt: number
  /** How long the cache that request wrote holds: 300000 (5 min) or 3600000 (1 h). */
  ttlMs: number
  /** Input tokens of the last response (uncached, written and read together); absent before the first. */
  contextTokens?: number
  /** The same as a share of the model's window, 0 to 100. */
  contextPercent?: number
  /** Minute tick of the cache clock, so the row redraws while the cache runs down. */
  tick: number
  /** Family of the model the user chose for the main conversation (before any save mode); the yardstick for "cheaper". */
  family?: string
}

/** The settings dialog (/modelmanager): the draft as typed, and the last message. */
export type ModelManagerSettings = {
  /** One entry per userConfig field, as text ("A", "on", "70"); typed and checked on Apply. */
  draft: Record<string, string>
  /** Why Apply refused, or what it did; empty when there is nothing to say. */
  message: string
}

declare module 'claude-code' {
  interface PluginState {
    'modelmanager': {
      running: Record<string, ModelManagerRunningAgent>
      today: ModelManagerToday
      quota: ModelManagerQuota
      main: ModelManagerMain
      settings: ModelManagerSettings
    }
  }
}
