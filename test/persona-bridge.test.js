import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createPersonaBridge,
  personaAnimation,
  personaLine,
  sessionIdOf,
  userTextOf,
} from '../src/persona-bridge.js'

test('persona bridge sends the decision request and caches the posture', async () => {
  const calls = []
  const bridge = createPersonaBridge({
    endpoint: 'http://stub',
    personality: 'chubby_warm',
    fetchImpl: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) })
      return {
        ok: true,
        json: async () => ({
          behavior: 'set_boundary',
          behavior_label: '设边界/拒绝',
          mode: 'defensive',
          probs: { set_boundary: 0.35 },
        }),
      }
    },
  })

  const persona = await bridge.observe('s1', '你根本没用')
  assert.equal(persona.behavior, 'set_boundary')
  assert.equal(calls[0].url, 'http://stub/v1/decide')
  assert.equal(calls[0].body.personality, 'chubby_warm')
  assert.equal(calls[0].body.session_id, 's1')
})

test('persona bridge decorates state and pulse messages only', async () => {
  const bridge = createPersonaBridge({
    animate: true,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        behavior: 'soothe',
        behavior_label: '安抚',
        mode: 'normal',
        probs: { soothe: 0.4 },
      }),
    }),
  })
  await bridge.observe('s1', '我有点累')

  const state = bridge.decorate('s1', { kind: 'state', detail: '分析阶段' })
  assert.match(state.detail, /人格 安抚（soothe） 40%/)
  const personaMessage = bridge.message('s1')
  assert.equal(personaMessage.kind, 'persona')
  assert.equal(personaMessage.animation.state, null)
  assert.equal(personaMessage.detail, '人格 安抚（soothe） 40%')

  const task = bridge.decorate('s1', { kind: 'task', message: '任务' })
  assert.equal(task.detail, undefined)
  assert.equal(task.persona, undefined)
})

test('persona bridge is fail-open when the sidecar is down', async () => {
  const bridge = createPersonaBridge({
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED')
    },
  })
  assert.equal(await bridge.observe('s1', 'hello'), null)
  const message = { kind: 'state', detail: '分析阶段' }
  assert.equal(bridge.decorate('s1', message), message)
})

test('persona bridge ignores empty text and empty behavior', async () => {
  const bridge = createPersonaBridge({
    fetchImpl: async () => ({ ok: true, json: async () => ({ behavior: '' }) }),
  })
  assert.equal(await bridge.observe('s1', ''), null)
  assert.equal(await bridge.observe('s1', 'hi'), null)
})

test('persona animation maps only postures with a real clip', () => {
  assert.equal(personaAnimation({ behavior: 'deliberate' }).state, 'THINKING')
  assert.equal(personaAnimation({ behavior: 'tool_report' }).activity, 'using-tool')
  assert.equal(personaAnimation({ behavior: 'soothe' }).state, null)
  assert.equal(personaAnimation({ behavior: 'set_boundary' }).state, null)
})

test('helpers read text and session ids defensively', () => {
  assert.equal(userTextOf({ data: { message: { content: 'hi' } } }), 'hi')
  assert.equal(userTextOf({ data: { message: { content: [{ type: 'text', text: 'hi' }] } } }), 'hi')
  assert.equal(userTextOf({ data: { message: { content: ['hi', 'there'] } } }), 'hi there')
  assert.equal(userTextOf({}), '')
  assert.equal(sessionIdOf({ header: { id: 'abc' } }), 'abc')
  assert.equal(sessionIdOf({ id: 'def' }), 'def')
  assert.equal(sessionIdOf({}), 'unknown-session')
  assert.equal(personaLine(null), '')
})
