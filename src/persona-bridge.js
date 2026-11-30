const DEFAULT_ENDPOINT = 'http://127.0.0.1:8765'

export function userTextOf(event) {
  const data = event?.data ?? {}
  const content = data.message?.content ?? data.content ?? data.text
  if (typeof content === 'string') return content.slice(0, 500)
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : (typeof part?.text === 'string' ? part.text : '')))
      .filter(Boolean)
      .join(' ')
      .slice(0, 500)
  }
  return ''
}

export function sessionIdOf(session) {
  return String(session?.header?.id ?? session?.id ?? 'unknown-session')
}

export function personaLine(persona) {
  if (!persona || !persona.behavior) return ''
  const posture = persona.label ? `${persona.label}（${persona.behavior}）` : persona.behavior
  const mode = persona.mode && persona.mode !== 'normal' ? ` · ${persona.mode}` : ''
  const p = Number.isFinite(persona.p) ? ` ${Math.round(persona.p * 100)}%` : ''
  return `人格 ${posture}${p}${mode}`
}

const PERSONA_ANIMATION = {
  deliberate: { state: 'THINKING', reason: 'thinking clip' },
  probe: { state: 'THINKING', reason: 'thinking / listening' },
  tool_report: { state: 'WORKING', activity: 'using-tool', reason: 'working clip' },
  terse: { state: 'IDLE', reason: 'short reply' },
  handoff: { state: 'WAITING', reason: 'handoff / waiting' },
  soothe: { state: null, reason: 'bubble only: no soothe clip' },
  banter: { state: null, reason: 'bubble only: no banter clip' },
  set_boundary: { state: null, reason: 'bubble only: do not reuse ERROR' },
}

export function personaAnimation(persona) {
  const behavior = String(persona?.behavior ?? '')
  const plan = PERSONA_ANIMATION[behavior] ?? { state: null, reason: 'unknown behavior' }
  return {
    state: plan.state ?? null,
    activity: plan.activity ?? null,
    ttlMs: plan.state ? 1400 : null,
    reason: plan.reason,
  }
}

export function createPersonaBridge({
  endpoint = DEFAULT_ENDPOINT,
  personality = 'chubby_calm',
  animate = false,
  timeoutMs = 1500,
  fetchImpl = globalThis.fetch,
} = {}) {
  const cache = new Map()

  async function observe(sessionId, text) {
    if (!text || typeof fetchImpl !== 'function') return null
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(`${endpoint.replace(/\/+$/, '')}/v1/decide`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, personality, text, context_summary: text }),
        signal: controller.signal,
      })
      if (!response.ok) return null
      const data = await response.json()
      const persona = {
        behavior: String(data.behavior ?? ''),
        label: String(data.behavior_label ?? ''),
        mode: data.mode ? String(data.mode) : '',
        p: Number(data.probs?.[data.behavior]),
      }
      if (!persona.behavior) return null
      cache.set(sessionId, persona)
      return persona
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  function decorate(sessionId, message) {
    const persona = cache.get(sessionId)
    if (!persona || (message?.kind !== 'state' && message?.kind !== 'pulse')) return message
    const line = personaLine(persona)
    if (!line) return message
    return {
      ...message,
      persona,
      detail: message.detail ? `${message.detail} · ${line}` : line,
    }
  }

  function message(sessionId) {
    const persona = cache.get(sessionId)
    if (!persona) return null
    return {
      protocolVersion: 1,
      kind: 'persona',
      timestamp: Date.now(),
      persona,
      animation: animate ? personaAnimation(persona) : null,
      detail: personaLine(persona),
    }
  }

  return { observe, decorate, message, cache }
}
