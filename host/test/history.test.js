import test from 'node:test'
import assert from 'node:assert/strict'

import { isSubagentAddressError, readSessionRecords, subagentAddress } from '../lib/history.js'

test('recognises the host subagent-address rejection', () => {
  assert.equal(isSubagentAddressError({ code: 'session/agent-busy' }), true)
  assert.equal(
    isSubagentAddressError(new Error('subagent Sessions require their durable parent address')),
    true,
  )
  assert.equal(isSubagentAddressError(new Error('boom')), false)
  assert.equal(isSubagentAddressError(undefined), false)
})

test('resolves a durable parent address from the session list', async () => {
  const controller = {
    list: async () => ({ items: [{ sessionId: 'child', parentSessionId: 'parent', origin: 'subagent' }] }),
  }
  assert.deepEqual(await subagentAddress(controller, 'child', new AbortController().signal), {
    kind: 'subagent',
    parentSessionId: 'parent',
    childSessionId: 'child',
    mode: 'unknown',
  })
})

test('gives up when the parent is unknown', async () => {
  assert.equal(await subagentAddress({ list: async () => ({ items: [] }) }, 'child'), null)
  assert.equal(
    await subagentAddress(
      {
        list: async () => {
          throw new Error('nope')
        },
      },
      'child',
    ),
    null,
  )
})

test('forwards beforeSeq and the clamped page size to the host page API', async () => {
  const calls = []
  const controller = {
    page: async (request) => {
      calls.push(request)
      return { records: [{ seq: 1 }], hasMore: true, cursor: 9 }
    },
  }
  const result = await readSessionRecords({ sessionController: controller }, 's1', {
    maxMessages: 9999,
    beforeSeq: 42.6,
  })

  assert.equal(calls.length, 1)
  // 上限 200、下限 1（history.js 的 MAX_PAGE / clampInt）
  assert.equal(calls[0].maxMessages, 200)
  assert.equal(calls[0].beforeSeq, 43)
  assert.deepEqual(calls[0].address, { kind: 'session', sessionId: 's1' })
  assert.equal(result.source, 'page')
  assert.equal(result.hasMore, true)
  assert.equal(result.cursor, 9)
})

test('omits beforeSeq when it is missing or non-positive', async () => {
  for (const beforeSeq of [undefined, 0, -5, Number.NaN]) {
    const calls = []
    const controller = {
      page: async (request) => {
        calls.push(request)
        return { records: [] }
      },
    }
    await readSessionRecords({ sessionController: controller }, 's1', { beforeSeq })
    assert.equal('beforeSeq' in calls[0], false, `beforeSeq=${String(beforeSeq)} 不该透传`)
  }
})

test('falls back to events when page is unavailable, and reports the failure when nothing works', async () => {
  const controller = {
    events: async () => ({ events: [{ seq: 2 }] }),
  }
  const fallback = await readSessionRecords({ sessionController: controller }, 's1', { maxMessages: 5 })
  assert.equal(fallback.source, 'events')
  assert.deepEqual(fallback.records, [{ seq: 2 }])

  await assert.rejects(
    () => readSessionRecords({ sessionController: {} }, 's1'),
    /page: 当前 DSH 没有这个方法/,
  )
})

test('retries with a durable parent address for subagent sessions', async () => {
  const addresses = []
  const controller = {
    page: async (request) => {
      addresses.push(request.address)
      if (request.address.kind === 'session') throw new Error('subagent Sessions require their durable parent address')
      return { records: [{ seq: 3 }] }
    },
    list: async () => ({ items: [{ sessionId: 'child', parentSessionId: 'parent' }] }),
  }
  const result = await readSessionRecords({ sessionController: controller }, 'child')
  assert.equal(result.source, 'page')
  assert.equal(addresses.length, 2)
  assert.equal(addresses[1].kind, 'subagent')
  assert.equal(addresses[1].parentSessionId, 'parent')
})