// Routing policy of modelmanager: task classes, model ranks, prices and the
// system-prompt section that carries the rules into every request.

export const PLUGIN = 'modelmanager'

export type Family = 'haiku' | 'sonnet' | 'opus' | 'fable' | 'other'

/** Cheapest first. A rewrite only ever moves down this list, never up. */
const RANK: Record<Family, number> = { haiku: 1, sonnet: 2, opus: 3, fable: 4, other: 0 }

/** Model family of an alias or a full model id. */
export function familyOf(model: string | undefined): Family {
  const m = (model ?? '').toLowerCase()
  if (m.includes('haiku')) return 'haiku'
  if (m.includes('sonnet')) return 'sonnet'
  if (m.includes('opus')) return 'opus'
  if (m.includes('fable')) return 'fable'
  return 'other'
}

/** Our own subagent types and the model their task class needs. */
export const CLASS_OF_TYPE: Record<string, { cls: string; model: Family }> = {
  [`${PLUGIN}:k0-lookup`]: { cls: 'K0', model: 'haiku' },
  [`${PLUGIN}:k1-mechanical`]: { cls: 'K1', model: 'haiku' },
  [`${PLUGIN}:k2-execute`]: { cls: 'K2', model: 'sonnet' },
  [`${PLUGIN}:k4-review`]: { cls: 'K4', model: 'opus' },
  [`${PLUGIN}:planner`]: { cls: 'K3', model: 'opus' },
  // Built-in read-only search agent: lookup work.
  Explore: { cls: 'K0', model: 'haiku' },
}

export type SpawnDecision = { model?: Family; note?: string; cls?: string }

/**
 * Decide whether a subagent call asks for more model than its task class needs.
 * Only known agent types are judged; a general-purpose call is left as asked,
 * since its task class cannot be told reliably from its text.
 */
export function decideSpawn(subagentType: string, requested: string | undefined, description: string): SpawnDecision {
  const known = CLASS_OF_TYPE[subagentType]
  if (!known) return {}
  const asked = familyOf(requested)
  if (requested && asked !== 'other' && RANK[asked] > RANK[known.model]) {
    return {
      model: known.model,
      cls: known.cls,
      note: `${known.cls}: ${asked} -> ${known.model} (${description || subagentType})`,
    }
  }
  return { cls: known.cls }
}

/**
 * US dollars per million tokens. `cacheRead` where the list gives it; otherwise
 * 0.1x input is assumed. Null where no price is configured.
 */
export type Price = { input: number; output: number; cacheRead?: number } | null

/**
 * Defaults: Anthropic's API list prices of the current models, as of 2026-11-03
 * (Haiku 5.5 for prompts up to 100K tokens, Sonnet 5.5, Opus 5.5, Fable 5.2).
 * On a subscription nobody pays these per token; they serve as a common yardstick.
 * The user overrides them with `/modelmanager-stats price <family> <input> <output> [cacheRead]`.
 */
export const DEFAULT_PRICES: Record<Family, Price> = {
  haiku: { input: 0.1, output: 0.5 },
  sonnet: { input: 2, output: 10, cacheRead: 0.1 },
  opus: { input: 4, output: 20, cacheRead: 0.2 },
  fable: { input: 8, output: 40, cacheRead: 0.2 },
  other: null,
}

export const PRICES_AS_OF = '2026-11-03'

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }

export const ZERO: Tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

export function addTokens(a: Tokens, b: Tokens): Tokens {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  }
}

/**
 * Cost of tokens at a price. Cache writes at 1.25x the input price (the 5-minute
 * write premium); cache reads at the listed cache price, else 0.1x input (assumption).
 */
export function costUsd(t: Tokens, p: Price): number | null {
  if (!p) return null
  const read = p.cacheRead ?? p.input * 0.1
  return ((t.input + t.cacheWrite * 1.25) * p.input + t.cacheRead * read + t.output * p.output) / 1_000_000
}

/** Tokens weighted roughly as billed: a cache read costs about a tenth of fresh input. */
export function weighted(t: Tokens): number {
  return t.input + t.cacheWrite + t.output + t.cacheRead / 10
}

/** Share in percent, rounded; 0 when there is nothing yet. */
export function share(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0
}

export function policyText(mode: string): string {
  const common = [
    'Classify every task before acting: K0 lookup (find, read, summarize), K1 mechanical (fully specified edits, run tests and report), K2 execute a clear plan, K3 plan, design or diagnose, K4 security, crypto, protocols, concurrency, final review.',
    'A hand-off is a short brief: goal, files, steps, the check command, what not to touch. Give the subagent nothing more.',
    'A subagent starts at about 30,000 tokens before it does anything. Hand off only when the task will likely read well over that or takes several steps; a lookup of one or two files, one command or a small edit stays here.',
    'Check the result with the check command yourself, not by the report. If an executor fails twice, go one class up and say so.',
    `Announce each hand-off in one line, e.g. "K2 -> sonnet: refactor parser per plan".`,
  ]
  const byMode =
    mode === 'B'
      ? [
          'Mode B: you run on a cheap model. For K3 and K4 call modelmanager:planner, which returns a plan; then execute it yourself or hand parts to k0-lookup, k1-mechanical or k2-execute.',
        ]
      : [
          'Mode A: do K3 and K4 yourself. Hand K0 to modelmanager:k0-lookup, K1 to modelmanager:k1-mechanical, K2 to modelmanager:k2-execute, a second opinion on K4 to modelmanager:k4-review.',
        ]
  return ['ModelManager is active. Think big, run small.', ...byMode, ...common].join('\n')
}
