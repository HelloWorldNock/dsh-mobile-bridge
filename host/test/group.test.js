import test from 'node:test'
import assert from 'node:assert/strict'
import { createGroup, hashToken, normalizeBaseUrl } from '../lib/group.js'
import { BridgeError } from '../lib/auth.js'

function harness({ fetchImpl = null } = {}) {
  const state = { deviceId: 'HOSTA', hostName: 'PC-A', group: null, peers: [] }
  const saves = []
  const group = createGroup({
    state,
    save: async () => saves.push(Date.now()),
    logger: { info() {}, warn() {} },
    port: 48123,
    now: () => Date.now(),
    fetchImpl,
    heartbeatMs: 0
  })
  return { state, saves, group }
}

test('creates a group with a one-time invite', () => {
  const { group, state } = harness()
  const created = group.create({ name: '设计组' })
  assert.equal(created.group.name, '设计组')
  assert.match(created.invite.code, /^\d{6}$/)
  assert.equal(state.group.id, created.group.id)
  // SEC-01：组不再有"一份密钥=全组权限"的共享原文，快照也不能带出本机凭据。
  assert.equal(JSON.stringify(created).includes(state.group.selfToken), false, '快照不能带出本机凭据原文')
  assert.equal(state.group.secret ?? null, null, '新建组不再写共享组密钥')
  assert.equal(state.group.selfTokenHash, hashToken(state.group.selfToken))

  const joined = group.acceptJoin({ code: created.invite.code, baseUrl: 'http://10.0.0.2:48123', deviceId: 'HOSTB', name: 'PC-B' }, '10.0.0.2')
  assert.equal(joined.groupId, state.group.id)
  // 每个成员拿到的是一把只属于它的凭据；本机只保留摘要。
  assert.equal(joined.token, joined.secret)
  assert.equal(state.peers[0].tokenHash, hashToken(joined.token))
  assert.equal(group.tokenMatches(joined.token), true)
  assert.equal(joined.deviceId, 'HOSTA')
  assert.equal(state.peers.length, 1)
  assert.equal(state.peers[0].deviceId, 'HOSTB')
  assert.equal(state.peers[0].lastSeenAt === null, false)

  assert.throws(
    () => group.acceptJoin({ code: created.invite.code, baseUrl: 'http://10.0.0.3:48123', deviceId: 'HOSTC', name: 'PC-C' }, '10.0.0.3'),
    (error) => error instanceof BridgeError && error.code === 'group/invite-expired'
  )
})

test('rejects a wrong invite and refuses to join before the group exists', () => {
  const { group } = harness()
  assert.throws(
    () => group.acceptJoin({ code: '000000', baseUrl: 'http://10.0.0.2:48123', deviceId: 'HOSTB', name: 'PC-B' }, '10.0.0.2'),
    (error) => error.code === 'group/not-ready'
  )
  const created = group.create({})
  const code = created.invite.code === '000000' ? '000001' : '000000'
  assert.throws(
    () => group.acceptJoin({ code, baseUrl: 'http://10.0.0.2:48123', deviceId: 'HOSTB', name: 'PC-B' }, '10.0.0.2'),
    (error) => error.code === 'group/bad-invite' && error.status === 401
  )
})

test('joins a remote group and adopts its peers', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return {
      ok: true,
      status: 200,
      json: async () => ({
        groupId: 'grp_remote',
        name: '远端组',
        secret: 'dshg_remote',
        deviceId: 'HOSTZ',
        hostName: 'PC-Z',
        port: 48123,
        collabRoot: 'D:\\collab',
        collabWorkspaceId: 'wz',
        peers: [
          { deviceId: 'HOSTZ', name: 'PC-Z', baseUrl: 'http://10.0.0.9:48123' },
          { deviceId: 'HOSTY', name: 'PC-Y', baseUrl: 'http://10.0.0.8:48123' },
          { deviceId: 'HOSTA', name: 'PC-A', baseUrl: 'http://10.0.0.1:48123' }
        ]
      })
    }
  }
  const { group, state, saves } = harness({ fetchImpl })
  const snapshot = await group.joinRemote({
    baseUrl: 'http://10.0.0.9:48123/',
    code: '123456',
    selfBaseUrl: 'http://10.0.0.1:48123',
    collabRoot: 'F:\\collab',
    collabWorkspaceId: 'w9'
  })

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'http://10.0.0.9:48123/api/group/join')
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.deviceId, 'HOSTA')
  assert.equal(body.baseUrl, 'http://10.0.0.1:48123')
  assert.equal(body.collabRoot, 'F:\\collab')
  assert.equal(body.collabWorkspaceId, 'w9')

  assert.equal(state.group.id, 'grp_remote')
  assert.equal(state.group.selfToken, 'dshg_remote')
  assert.deepEqual(state.peers.map((peer) => peer.deviceId).sort(), ['HOSTY', 'HOSTZ'])
  const hostZ = state.peers.find((peer) => peer.deviceId === 'HOSTZ')
  assert.equal(hostZ.collabRoot, 'D:\\collab')
  assert.equal(hostZ.collabWorkspaceId, 'wz')
  // 0.9.23 起本机 selfToken 不再是入站候选（它会被发给每个 peer，认它就等于发永久通行证）。
  assert.equal(group.secretMatches('dshg_remote'), false, '本机凭据不能作为入站凭据')
  assert.equal(snapshot.peers.length, 2)
  assert.ok(saves.length > 0)
})

test('accepts an address pasted without the http:// prefix', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    return {
      ok: true,
      status: 200,
      json: async () => ({ groupId: 'grp_remote', name: '远端组', secret: 'dshg_remote', deviceId: 'HOSTZ', peers: [] })
    }
  }
  const { group, state } = harness({ fetchImpl })
  await group.joinRemote({ baseUrl: '10.0.0.9:48123', code: '123456', selfBaseUrl: '10.0.0.1:48123' })

  assert.equal(calls[0], 'http://10.0.0.9:48123/api/group/join')
  assert.equal(state.group.id, 'grp_remote')
  assert.equal(state.peers[0].baseUrl, 'http://10.0.0.9:48123')
})

test('normalizes self-declared addresses and rejects junk', () => {
  assert.equal(normalizeBaseUrl('192.168.1.10:48123'), 'http://192.168.1.10:48123')
  assert.equal(normalizeBaseUrl('  http://192.168.1.10:48123/  '), 'http://192.168.1.10:48123')
  assert.equal(normalizeBaseUrl('https://dsh-a.tail1.ts.net:48123'), 'https://dsh-a.tail1.ts.net:48123')
  assert.equal(normalizeBaseUrl('ftp://192.168.1.10:48123'), null)
  assert.equal(normalizeBaseUrl('u:p@192.168.1.10:48123'), null)
  assert.equal(normalizeBaseUrl('   '), null)
  assert.equal(normalizeBaseUrl(null), null)
})

test('reports a friendly error when the remote host is unreachable', async () => {
  const fetchImpl = async () => {
    throw new Error('ECONNREFUSED')
  }
  const { group } = harness({ fetchImpl })
  await assert.rejects(
    () => group.joinRemote({ baseUrl: 'http://10.0.0.9:48123', code: '123456' }),
    (error) => error.code === 'group/unreachable' && error.status === 502
  )
  assert.throws(() => group.rotateInvite(), (error) => error.code === 'group/not-ready')
})

test('gossips peers and tracks online status in the heartbeat', async () => {
  let seen = 0
  let firstUrl = null
  const fetchImpl = async (url, init) => {
    seen += 1
    assert.equal(init.headers.authorization, 'Bearer dshg_secret')
    if (firstUrl === null) firstUrl = url
    return {
      ok: true,
      status: 200,
      json: async () => ({
        groupId: 'grp_1',
        deviceId: 'HOSTB',
        hostName: 'PC-B',
        version: '0.9.0',
        peers: [
          { deviceId: 'HOSTB', name: 'PC-B', baseUrl: 'http://10.0.0.2:48123' },
          { deviceId: 'HOSTC', name: 'PC-C', baseUrl: 'http://10.0.0.3:48123' }
        ]
      })
    }
  }
  const { state, group } = harness({ fetchImpl })
  state.group = { id: 'grp_1', name: 'g', secret: 'dshg_secret', createdAt: new Date().toISOString() }
  state.peers = [{ deviceId: 'HOSTB', name: 'PC-B', baseUrl: 'http://10.0.0.2:48123', addedAt: new Date().toISOString(), lastSeenAt: null, version: null, groupId: 'grp_1' }]

  await group.refresh()
  assert.equal(seen, 1)
  assert.equal(firstUrl, 'http://10.0.0.2:48123/api/group/hello')
  assert.equal(state.peers.length, 2)
  assert.equal(state.peers[0].version, '0.9.0')
  assert.notEqual(state.peers[0].lastSeenAt, null)
  assert.equal(state.peers[1].deviceId, 'HOSTC')

  await group.refresh()
  assert.equal(seen, 3, '两台 peer 各探活一次')
  assert.equal(state.peers.length, 2, '已有的 peer 不会被重复添加')
})

test('resolves peers by id, name or prefix and forgets them on demand', () => {
  const { state, group } = harness()
  state.group = { id: 'grp_1', name: 'g', secret: 'dshg_secret', createdAt: new Date().toISOString() }
  group.upsertPeer({ deviceId: 'HOSTB1234', name: 'B 渲染机', baseUrl: 'http://10.0.0.2:48123' })
  assert.equal(group.peerOf('HOSTB1234').name, 'B 渲染机')
  assert.equal(group.peerOf('b 渲染机').deviceId, 'HOSTB1234')
  assert.equal(group.peerOf('1234').deviceId, 'HOSTB1234')
  assert.equal(group.peerOf('nobody'), null)
  assert.throws(() => group.upsertPeer({ deviceId: 'HOSTA', baseUrl: 'http://10.0.0.1:48123' }), (error) => error.code === 'group/bad-peer')

  assert.equal(group.removePeer('HOSTB1234'), true)
  assert.equal(group.removePeer('HOSTB1234'), false)
  assert.equal(group.snapshot().peers.length, 0)
})

test('leaving the group clears the secret and peers', async () => {
  const { state, group } = harness()
  group.create({})
  group.upsertPeer({ deviceId: 'HOSTB', name: 'PC-B', baseUrl: 'http://10.0.0.2:48123' })
  const snapshot = group.leave()
  assert.equal(snapshot.group, null)
  assert.equal(state.peers.length, 0)
  assert.equal(group.secretMatches(state.group?.secret ?? 'x'), false)
})

test('accepts only known member credentials and drops them when the peer is removed', () => {
  const { group, state } = harness()
  const created = group.create({})
  const joined = group.acceptJoin(
    { code: created.invite.code, baseUrl: 'http://10.0.0.2:48123', deviceId: 'HOSTB', name: 'PC-B' },
    '10.0.0.2'
  )

  assert.equal(group.tokenMatches(state.group.selfToken), false, '本机凭据不作为入站凭据')
  assert.equal(group.tokenMatches(joined.token), true, '成员凭据可用')
  assert.equal(group.tokenMatches('dshp_wrong'), false)
  assert.equal(group.tokenMatches(''), false)
  assert.equal(group.tokenMatches(null), false)

  // 撤销成员：摘要消失后，那把凭据立刻失效（不需要重建整个组）。
  group.removePeer('HOSTB')
  assert.equal(group.tokenMatches(joined.token), false)
})

test('heartbeat sends the host credential and learns member hashes', async () => {
  const sent = []
  const fetchImpl = async (url, init) => {
    sent.push({ url, authorization: init.headers.authorization })
    return {
      ok: true,
      status: 200,
      json: async () => ({
        deviceId: 'HOSTB',
        version: '0.9.22',
        peers: [],
        members: [
          { deviceId: 'HOSTB', tokenHash: 'hash-b' },
          { deviceId: 'HOSTA', tokenHash: 'self-hash-should-be-ignored' }
        ]
      })
    }
  }
  const { state, group } = harness({ fetchImpl })
  group.create({})
  group.upsertPeer({ deviceId: 'HOSTB', name: 'B', baseUrl: 'http://10.0.0.2:48123' })

  await group.refresh()

  assert.equal(sent[0].url, 'http://10.0.0.2:48123/api/group/hello')
  assert.equal(sent[0].authorization, `Bearer ${state.group.selfToken}`, '出站用本机成员凭据')
  assert.equal(state.peers[0].tokenHash, 'hash-b', '学到对端摘要')
  assert.equal(group.members().some((member) => member.tokenHash === 'self-hash-should-be-ignored'), false)
})

test('ignores member hashes claimed on behalf of a third party by a non-owner', async () => {
  // 任何成员都能在响应里替别人写一条摘要，若照单全收就等于：被移出组的成员可以预埋一把
  // 自己掌握的凭据，撤销失效；或把任意机器的凭据"提"进组。
  const fetchImpl = async (url) => {
    // 问到 HOSTB 时它替 HOSTC 声明；问到 HOSTC 时它只声明自己。
    if (String(url).includes('10.0.0.2')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          deviceId: 'HOSTB',
          peers: [],
          members: [
            { deviceId: 'HOSTB', tokenHash: 'hash-b' },
            { deviceId: 'HOSTC', tokenHash: 'claimed-by-b' }
          ]
        })
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ deviceId: 'HOSTC', peers: [], members: [{ deviceId: 'HOSTC', tokenHash: 'self-c' }] })
    }
  }
  const { state, group } = harness({ fetchImpl })
  group.create({})
  group.upsertPeer({ deviceId: 'HOSTB', name: 'B', baseUrl: 'http://10.0.0.2:48123' })
  group.upsertPeer({ deviceId: 'HOSTC', name: 'C', baseUrl: 'http://10.0.0.3:48123' })

  await group.refresh()

  assert.equal(state.peers.find((peer) => peer.deviceId === 'HOSTB').tokenHash, 'hash-b', '对方声明自己：接受')
  assert.equal(state.peers.find((peer) => peer.deviceId === 'HOSTC').tokenHash, 'self-c', '自声明被接受，但第三方那次没覆盖成 claimed-by-b')
})