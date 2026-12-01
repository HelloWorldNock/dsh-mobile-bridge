import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { BridgeError } from './auth.js'

const INVITE_TTL_MS = 300_000
const INVITE_MAX_FAILURES = 5
const MAX_INVITE_ATTEMPTS_PER_MINUTE = 10
const HEARTBEAT_MS = 30_000
const PEER_OFFLINE_MS = 90_000
const FETCH_TIMEOUT_MS = 8_000

/**
 * 凭据摘要（hex）。`state.json` 里只存这个，不存可直接使用的原文——
 * 组密钥泄露等于把整台机器的会话接口交出去（0.9.22 SEC-01）。
 */
export function hashToken(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function cleanText(value, max) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max)
}

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i

/**
 * 把用户填的地址收敛成 http(s)://host[:port]。
 * 面板上常见只填 `192.168.1.10:48123`，少了 http:// 时按 http 处理，
 * 而不是直接判非法——否则用户只会看到「点击加入没反应」。
 */
export function normalizeBaseUrl(value) {
  if (typeof value !== 'string') return null
  const text = value.trim().replace(/\/+$/, '')
  if (text === '') return null
  const withScheme = HAS_SCHEME.test(text) ? text : `http://${text}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username !== '' || url.password !== '') return null
    return `${url.protocol}//${url.host}`
  } catch {
    return null
  }
}

/**
 * 绑定组：同一部手机绑定过的 PC 端互相登记成 peer，形成一个小型协作组。
 * 组内用一次性邀请码换一把共享密钥，密钥只存 SHA-256（与本机 state.json 同权限）。
 * peer 之间走「手机 API」互相下任务，但 peer token 不算手机在线，不会抢审批。
 */
export function createGroup({
  state,
  save,
  logger,
  port = 0,
  now = () => Date.now(),
  fetchImpl = globalThis.fetch,
  heartbeatMs = HEARTBEAT_MS
}) {
  let invite = null
  let timer = null
  let refreshing = false
  const inviteAttempts = new Map()
  let saveChain = Promise.resolve()

  function persist() {
    saveChain = saveChain
      .then(() => save())
      .catch((error) => logger?.warn?.(`[mobile-bridge] failed to persist group: ${String(error)}`))
    return saveChain
  }

  function resolvePort() {
    const value = typeof port === 'function' ? port() : port
    return Number.isFinite(value) ? value : 0
  }

  function peerPublic(peer) {
    const lastSeen = peer.lastSeenAt === null ? null : Date.parse(peer.lastSeenAt)
    const stale = lastSeen === null || Number.isNaN(lastSeen) || now() - lastSeen > PEER_OFFLINE_MS
    return {
      deviceId: peer.deviceId,
      name: peer.name,
      baseUrl: peer.baseUrl,
      groupId: peer.groupId ?? null,
      version: peer.version ?? null,
      collabRoot: typeof peer.collabRoot === 'string' ? peer.collabRoot : null,
      collabWorkspaceId: typeof peer.collabWorkspaceId === 'string' ? peer.collabWorkspaceId : null,
      addedAt: peer.addedAt,
      lastSeenAt: peer.lastSeenAt,
      status: stale ? 'offline' : 'online'
    }
  }

  /**
   * 组内互看用的 peer 视图：多带一个 `tokenHash`。
   * 只发摘要——对端拿它校验成员身份，拿到摘要本身没有可用性。
   */
  function peerWire(peer) {
    return { ...peerPublic(peer), tokenHash: typeof peer.tokenHash === 'string' ? peer.tokenHash : null }
  }

  /** 成员凭据摘要表（含本机）：握手响应带上它，peer 之间才知道彼此的凭据摘要。 */
  function members() {
    if (state.group === null) return []
    const list = []
    const selfHash =
      typeof state.group.selfTokenHash === 'string'
        ? state.group.selfTokenHash
        : typeof state.group.selfToken === 'string'
          ? hashToken(state.group.selfToken)
          : null
    if (typeof selfHash === 'string') list.push({ deviceId: state.deviceId, tokenHash: selfHash })
    for (const peer of state.peers) {
      if (typeof peer.tokenHash === 'string') list.push({ deviceId: peer.deviceId, tokenHash: peer.tokenHash })
    }
    return list
  }

  function snapshot() {
    return {
      group:
        state.group === null
          ? null
          : { id: state.group.id, name: state.group.name, createdAt: state.group.createdAt },
      peers: state.peers.map(peerPublic),
      invite: currentInvite()
    }
  }

  function currentInvite() {
    if (invite === null || invite.expiresAt <= now()) return null
    return { code: invite.code, expiresAt: new Date(invite.expiresAt).toISOString() }
  }

  function rotateInvite() {
    if (state.group === null) throw new BridgeError('group/not-ready', '请先创建绑定组', 409)
    invite = {
      code: String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0'),
      expiresAt: now() + INVITE_TTL_MS,
      failures: 0
    }
    return currentInvite()
  }

  function create({ name } = {}) {
    if (state.group !== null) {
      return { ...snapshot(), invite: currentInvite() ?? rotateInvite() }
    }
    const label = cleanText(name, 40) || `${state.hostName} 的绑定组`
    // 每台机器一把自己的成员凭据：组主密钥不再存在，也就没有"一份密钥=全组权限"的东西可泄露。
    const selfToken = `dshp_${randomBytes(32).toString('base64url')}`
    state.group = {
      id: `grp_${randomBytes(5).toString('hex')}`,
      name: label,
      createdAt: new Date(now()).toISOString(),
      ownerDeviceId: state.deviceId,
      selfToken,
      selfTokenHash: hashToken(selfToken)
    }
    state.peers = []
    invite = null
    persist()
    logger?.info?.(`[mobile-bridge] group ${state.group.id} created`)
    return { ...snapshot(), invite: rotateInvite() }
  }

  function leave() {
    state.group = null
    state.peers = []
    invite = null
    persist()
    return snapshot()
  }

  function checkInviteRate(ip) {
    const key = ip || 'unknown'
    const cutoff = now() - 60_000
    const list = (inviteAttempts.get(key) ?? []).filter((time) => time > cutoff)
    if (list.length >= MAX_INVITE_ATTEMPTS_PER_MINUTE) {
      throw new BridgeError('group/rate-limited', '绑定尝试过于频繁，请稍后再试', 429)
    }
    list.push(now())
    inviteAttempts.set(key, list)
  }

  function verifyInvite(code, ip) {
    checkInviteRate(ip)
    if (state.group === null) throw new BridgeError('group/not-ready', '对端尚未创建绑定组', 409)
    const active = currentInvite()
    if (active === null) throw new BridgeError('group/invite-expired', '邀请码已过期，请在本机重新生成', 410)
    if (invite.failures >= INVITE_MAX_FAILURES) {
      invite = null
      throw new BridgeError('group/invite-locked', '邀请码错误次数过多，请重新生成', 429)
    }
    if (typeof code !== 'string' || code.trim() !== invite.code) {
      invite.failures += 1
      throw new BridgeError('group/bad-invite', '邀请码不正确', 401)
    }
    invite = null
    return true
  }

  function upsertPeer({ deviceId, name, baseUrl, version = null, groupId = null, collabRoot = null, collabWorkspaceId = null, tokenHash = null }) {
    const id = cleanText(deviceId, 64)
    const url = normalizeBaseUrl(baseUrl)
    if (id === '' || url === null) throw new BridgeError('group/bad-peer', '缺少对端的设备标识或地址', 400)
    if (id === state.deviceId) throw new BridgeError('group/bad-peer', '不能把本机加进绑定组', 400)
    const existing = state.peers.find((peer) => peer.deviceId === id)
    if (existing !== undefined) {
      existing.name = cleanText(name, 64) || existing.name
      existing.baseUrl = url
      existing.groupId = groupId ?? state.group?.id ?? null
      existing.version = version
      if (typeof collabRoot === 'string') existing.collabRoot = collabRoot
      if (typeof collabWorkspaceId === 'string') existing.collabWorkspaceId = collabWorkspaceId
      // 摘要只在明确给了新值时覆盖：gossip 里缺字段不能把已知凭据抹掉。
      if (typeof tokenHash === 'string' && tokenHash !== '') existing.tokenHash = tokenHash
      return existing
    }
    const peer = {
      deviceId: id,
      name: cleanText(name, 64) || id,
      baseUrl: url,
      groupId: groupId ?? state.group?.id ?? null,
      version,
      collabRoot: typeof collabRoot === 'string' ? collabRoot : null,
      collabWorkspaceId: typeof collabWorkspaceId === 'string' ? collabWorkspaceId : null,
      tokenHash: typeof tokenHash === 'string' && tokenHash !== '' ? tokenHash : null,
      addedAt: new Date(now()).toISOString(),
      lastSeenAt: null
    }
    state.peers.push(peer)
    return peer
  }

  function removePeer(deviceId) {
    const before = state.peers.length
    state.peers = state.peers.filter((peer) => peer.deviceId !== deviceId)
    if (state.peers.length !== before) persist()
    return before !== state.peers.length
  }

  /** 对端用自己的邀请码加入：登记它，并下发一把**只属于它**的成员凭据。 */
  function acceptJoin(
    { code, baseUrl, deviceId, name, version, collabRoot = null, collabWorkspaceId = null, selfCollabRoot = null, selfCollabWorkspaceId = null },
    ip
  ) {
    verifyInvite(code, ip)
    // 一成员一凭据：本机只留摘要。对端拿到的原文只代表它自己，撤销就是删这一条。
    const memberToken = `dshp_${randomBytes(32).toString('base64url')}`
    const peer = upsertPeer({
      deviceId,
      name,
      baseUrl: normalizeBaseUrl(baseUrl) ?? `http://${ip ?? '127.0.0.1'}:${resolvePort()}`,
      version,
      collabRoot: typeof collabRoot === 'string' ? collabRoot : null,
      collabWorkspaceId: typeof collabWorkspaceId === 'string' ? collabWorkspaceId : null,
      tokenHash: hashToken(memberToken)
    })
    peer.lastSeenAt = new Date(now()).toISOString()
    persist()
    logger?.info?.(`[mobile-bridge] peer ${peer.deviceId} (${peer.name}) joined group ${state.group.id}`)
    return {
      groupId: state.group.id,
      name: state.group.name,
      // `token` 是 0.9.22 起的正式字段；`secret` 保留给 0.9.21 客户端读取（值相同，权限只到它自己）。
      token: memberToken,
      secret: memberToken,
      deviceId: state.deviceId,
      hostName: state.hostName,
      port: resolvePort(),
      version: null,
      collabRoot: typeof selfCollabRoot === 'string' && selfCollabRoot !== '' ? selfCollabRoot : null,
      collabWorkspaceId:
        typeof selfCollabWorkspaceId === 'string' && selfCollabWorkspaceId !== '' ? selfCollabWorkspaceId : null,
      peers: state.peers.map(peerWire),
      members: members()
    }
  }

  /** 本机拿着对端的邀请码加入别人的组。 */
  async function joinRemote({ baseUrl, code, selfBaseUrl = null, collabRoot = null, collabWorkspaceId = null }) {
    const target = normalizeBaseUrl(baseUrl)
    if (target === null) throw new BridgeError('group/bad-url', '请填写对端地址，例如 http://192.168.1.10:48123', 400)
    if (typeof fetchImpl !== 'function') throw new BridgeError('group/unavailable', '当前运行时不支持网络请求', 501)
    let payload
    try {
      const response = await fetchImpl(`${target}/api/group/join`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          code: typeof code === 'string' ? code.trim() : '',
          baseUrl: normalizeBaseUrl(selfBaseUrl) ?? null,
          deviceId: state.deviceId,
          name: state.hostName,
          version: null,
          collabRoot: typeof collabRoot === 'string' && collabRoot !== '' ? collabRoot : null,
          collabWorkspaceId:
            typeof collabWorkspaceId === 'string' && collabWorkspaceId !== '' ? collabWorkspaceId : null
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      payload = await response.json().catch(() => null)
      if (!response.ok || payload === null) {
        const message = typeof payload?.error?.message === 'string' ? payload.error.message : `对端返回 ${response.status}`
        throw new BridgeError('group/join-failed', message, response.status === 401 ? 401 : 400)
      }
    } catch (error) {
      if (error instanceof BridgeError) throw error
      throw new BridgeError('group/unreachable', `无法连接对端：${String(error?.message ?? error)}`, 502)
    }
    // 0.9.22 的对端下发 `token`；0.9.21 下发 `secret`（值同样是"只属于本机"的成员凭据）。
    const credential =
      typeof payload.token === 'string' && payload.token !== ''
        ? payload.token
        : typeof payload.secret === 'string'
          ? payload.secret
          : ''
    if (credential === '' || typeof payload.groupId !== 'string') {
      throw new BridgeError('group/join-failed', '对端没有下发成员凭据', 502)
    }
    state.group = {
      id: payload.groupId,
      name: cleanText(payload.name, 40) || '绑定组',
      createdAt: new Date(now()).toISOString(),
      ownerDeviceId: typeof payload.deviceId === 'string' ? payload.deviceId : null,
      // 自己的凭据必须可用（要拿它去和 peer 握手），所以存原文；它不是"全组通用密钥"。
      selfToken: credential,
      selfTokenHash: hashToken(credential)
    }
    state.peers = []
    upsertPeer({
      deviceId: payload.deviceId,
      name: payload.hostName,
      baseUrl: target,
      version: payload.version ?? null,
      collabRoot: typeof payload.collabRoot === 'string' ? payload.collabRoot : null,
      collabWorkspaceId: typeof payload.collabWorkspaceId === 'string' ? payload.collabWorkspaceId : null,
      tokenHash: typeof payload.selfTokenHash === 'string' ? payload.selfTokenHash : null
    })
    for (const peer of Array.isArray(payload.peers) ? payload.peers : []) {
      if (peer?.deviceId === state.deviceId || peer?.deviceId === payload.deviceId) continue
      if (typeof peer?.baseUrl !== 'string') continue
      try {
        upsertPeer({
          deviceId: peer.deviceId,
          name: peer.name,
          baseUrl: peer.baseUrl,
          version: peer.version ?? null,
          collabRoot: typeof peer.collabRoot === 'string' ? peer.collabRoot : null,
          collabWorkspaceId: typeof peer.collabWorkspaceId === 'string' ? peer.collabWorkspaceId : null,
          tokenHash: typeof peer.tokenHash === 'string' ? peer.tokenHash : null
        })
      } catch {
        // 缺地址的 gossip 条目直接丢弃
      }
    }
    const self = state.peers.find((peer) => peer.deviceId === payload.deviceId)
    if (self !== undefined) self.lastSeenAt = new Date(now()).toISOString()
    invite = null
    persist()
    logger?.info?.(`[mobile-bridge] joined group ${state.group.id} at ${target}`)
    return snapshot()
  }

  /**
   * 组内凭据校验：把传入 token 算摘要，与「本机自留凭据 / 已知成员凭据 / 迁移保留的旧共享密钥
   * 摘要」逐一定时安全比较。`state.json` 里没有全组通用的原文可偷。
   */
  function tokenMatches(token) {
    if (state.group === null) return false
    if (typeof token !== 'string' || token === '') return false
    const digest = hashToken(token)
    const candidates = new Set()
    // 注意：**不**把本机 selfTokenHash 放进候选集。出站心跳会把 selfToken 发给每个 peer，
    // 一旦本机又接受它，任何 peer（以及抓包的人）就握着一把"永久通行证"，
    // removePeer 也撤不掉（那删的是对方自己的摘要）。本机从不给自己发请求，没有它也不影响。
    if (typeof state.group.legacySecretHash === 'string' && state.group.legacySecretHash !== '') {
      candidates.add(state.group.legacySecretHash)
    }
    // 兼容：迁移前遗留的明文（只可能出现在内存里，normalizeState 会把它挪成摘要）。
    if (typeof state.group.secret === 'string' && state.group.secret !== '') candidates.add(hashToken(state.group.secret))
    for (const peer of state.peers) {
      if (typeof peer.tokenHash === 'string' && peer.tokenHash !== '') candidates.add(peer.tokenHash)
    }
    let matched = false
    for (const candidate of candidates) {
      if (candidate.length !== digest.length) continue
      if (timingSafeEqual(Buffer.from(candidate), Buffer.from(digest))) matched = true
    }
    return matched
  }

  /** 兼容 0.9.21 的调用点：语义与 `tokenMatches` 相同。 */
  function secretMatches(token) {
    return tokenMatches(token)
  }

  function peerOf(reference) {
    const text = cleanText(reference, 80)
    if (text === '') return null
    const direct = state.peers.find((peer) => peer.deviceId === text)
    if (direct !== undefined) return direct
    const lower = text.toLowerCase()
    const byName = state.peers.find((peer) => peer.name.toLowerCase() === lower)
    if (byName !== undefined) return byName
    return state.peers.find((peer) => peer.deviceId.includes(text) || peer.name.toLowerCase().includes(lower)) ?? null
  }

  /** 心跳：刷新每个 peer 的在线状态，并把对方知道的 peer 合进来（gossip）。 */
  async function refresh() {
    if (refreshing || typeof fetchImpl !== 'function') return
    if (state.group === null || state.peers.length === 0) return
    // 出站用自己的成员凭据（0.9.22）；迁移前的明文只在内存里出现，这里兜一下。
    const credential =
      typeof state.group.selfToken === 'string' && state.group.selfToken !== ''
        ? state.group.selfToken
        : typeof state.group.secret === 'string'
          ? state.group.secret
          : ''
    if (credential === '') return
    refreshing = true
    try {
      for (const peer of [...state.peers]) {
        try {
          const response = await fetchImpl(`${peer.baseUrl}/api/group/hello`, {
            method: 'POST',
            headers: { authorization: `Bearer ${credential}` },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
          })
          if (!response.ok) {
            peer.lastSeenAt = peer.lastSeenAt ?? null
            continue
          }
          const payload = await response.json().catch(() => null)
          peer.lastSeenAt = new Date(now()).toISOString()
          if (typeof payload?.version === 'string') peer.version = payload.version
          if (typeof payload?.collabRoot === 'string') peer.collabRoot = payload.collabRoot
          if (typeof payload?.collabWorkspaceId === 'string') peer.collabWorkspaceId = payload.collabWorkspaceId
          // 成员凭据摘要随握手同步：这样 peer 之间互相请求时不必共享任何原文。
          for (const member of Array.isArray(payload?.members) ? payload.members : []) {
            if (typeof member?.deviceId !== 'string' || typeof member?.tokenHash !== 'string') continue
            if (member.deviceId === state.deviceId) continue
            // 只接受两种声明：对方说自己（member.deviceId === peer.deviceId），
            // 或**组主**说别人（ownerDeviceId === peer.deviceId）。否则任何成员都能替第三方
            // 预埋一把自己掌握的摘要，撤销就该失效了。
            const selfClaim = member.deviceId === peer.deviceId
            const ownerClaim = typeof state.group.ownerDeviceId === 'string' && state.group.ownerDeviceId === peer.deviceId
            if (!selfClaim && !ownerClaim) continue
            const known = state.peers.find((item) => item.deviceId === member.deviceId)
            if (known !== undefined) known.tokenHash = member.tokenHash
          }
          for (const other of Array.isArray(payload?.peers) ? payload.peers : []) {
            if (other?.deviceId === state.deviceId) continue
            if (state.peers.some((item) => item.deviceId === other?.deviceId)) continue
            if (typeof other?.baseUrl !== 'string') continue
            try {
              upsertPeer({
                deviceId: other.deviceId,
                name: other.name,
                baseUrl: other.baseUrl,
                collabRoot: typeof other.collabRoot === 'string' ? other.collabRoot : null,
                collabWorkspaceId: typeof other.collabWorkspaceId === 'string' ? other.collabWorkspaceId : null
              })
            } catch {
              // 忽略不合法的 gossip 条目
            }
          }
        } catch {
          // 单点不可达不影响其它 peer
        }
      }
      persist()
    } finally {
      refreshing = false
    }
  }

  function start() {
    if (timer !== null || heartbeatMs <= 0) return
    timer = setInterval(() => {
      void refresh()
    }, heartbeatMs)
    timer.unref?.()
  }

  function dispose() {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  return {
    snapshot,
    create,
    leave,
    rotateInvite,
    acceptJoin,
    joinRemote,
    tokenMatches,
    secretMatches,
    members,
    peerOf,
    upsertPeer,
    removePeer,
    refresh,
    start,
    dispose,
    get group() {
      return state.group
    }
  }
}
