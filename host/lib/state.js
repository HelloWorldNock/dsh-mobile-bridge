import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import os from 'node:os'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

// 审批 / 提问 / 计划审阅的默认超时。这是全仓唯一一处定义：
// lib/index.js 的 DEFAULTS 直接引用它，面板（lib/client.js）也按这三个数显示。
export const TIMEOUT_DEFAULTS = Object.freeze({
  approvalTimeoutMs: 120_000,
  questionTimeoutMs: 120_000,
  planReviewTimeoutMs: 180_000
})

export function resolveDshHome() {
  return process.env.DSH_HOME && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME.trim()
    : join(os.homedir(), '.dsh')
}

export function defaultStatePath() {
  return join(resolveDshHome(), 'storages', 'mobile-bridge', 'state.json')
}

export function shortId(bytes = 5) {
  const buf = randomBytes(bytes)
  let out = ''
  let bits = 0
  let value = 0
  for (const byte of buf) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out.slice(0, Math.ceil((bytes * 8) / 5))
}

export function createDefaultState() {
  return {
    version: 1,
    deviceId: shortId(5),
    hostName: os.hostname(),
    createdAt: new Date().toISOString(),
    devices: [],
    group: null,
    peers: [],
    settings: {
      phoneFirst: true,
      discovery: true,
      approvalTimeoutMs: TIMEOUT_DEFAULTS.approvalTimeoutMs,
      questionTimeoutMs: TIMEOUT_DEFAULTS.questionTimeoutMs,
      planReviewTimeoutMs: TIMEOUT_DEFAULTS.planReviewTimeoutMs,
      collabWorkspaceId: '',
      collabRoot: '',
      workspaceRoot: '',
      embeddedTailscale: false,
      tailscaleAuthKey: '',
      tailscaleHostname: '',
      tailscaleStateDir: ''
    }
  }
}

function normalizeState(raw) {
  const base = createDefaultState()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return base
  const settings = raw.settings !== null && typeof raw.settings === 'object' ? raw.settings : {}
  return {
    version: 1,
    deviceId: typeof raw.deviceId === 'string' && raw.deviceId !== '' ? raw.deviceId : base.deviceId,
    hostName: typeof raw.hostName === 'string' && raw.hostName !== '' ? raw.hostName : base.hostName,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : base.createdAt,
    devices: Array.isArray(raw.devices)
      ? raw.devices
          .filter((d) => d !== null && typeof d === 'object' && typeof d.id === 'string' && typeof d.tokenHash === 'string')
          .map((d) => ({
            id: d.id,
            installId: typeof d.installId === 'string' ? d.installId : d.id,
            name: typeof d.name === 'string' ? d.name : 'Android device',
            model: typeof d.model === 'string' ? d.model : '',
            tokenHash: d.tokenHash,
            createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
            lastSeenAt: typeof d.lastSeenAt === 'string' ? d.lastSeenAt : null,
            revokedAt: typeof d.revokedAt === 'string' ? d.revokedAt : null
          }))
      : [],
    group:
      raw.group !== null && typeof raw.group === 'object' && typeof raw.group.id === 'string'
        ? {
            id: raw.group.id,
            name: typeof raw.group.name === 'string' ? raw.group.name : '绑定组',
            createdAt: typeof raw.group.createdAt === 'string' ? raw.group.createdAt : new Date().toISOString(),
            ownerDeviceId: typeof raw.group.ownerDeviceId === 'string' ? raw.group.ownerDeviceId : null,
            // 本机自己的成员凭据：必须可用（出站握手要拿它），但它只代表这一台机器。
            selfToken: typeof raw.group.selfToken === 'string' ? raw.group.selfToken : '',
            selfTokenHash: typeof raw.group.selfTokenHash === 'string' ? raw.group.selfTokenHash : '',
            // 0.9.21 遗留的共享组密钥摘要：迁移后保留，让老成员的入站请求还能通过。
            legacySecretHash: typeof raw.group.legacySecretHash === 'string' ? raw.group.legacySecretHash : null,
            // 只在迁移窗口里出现：migrateGroupAuth 会把它换成 legacySecretHash 后清掉。
            secret: typeof raw.group.secret === 'string' ? raw.group.secret : null
          }
        : null,
    peers: Array.isArray(raw.peers)
      ? raw.peers
          .filter((p) => p !== null && typeof p === 'object' && typeof p.deviceId === 'string' && typeof p.baseUrl === 'string')
          .map((p) => ({
            deviceId: p.deviceId,
            name: typeof p.name === 'string' ? p.name : p.deviceId,
            baseUrl: p.baseUrl,
            groupId: typeof p.groupId === 'string' ? p.groupId : null,
            version: typeof p.version === 'string' ? p.version : null,
            collabRoot: typeof p.collabRoot === 'string' ? p.collabRoot : null,
            collabWorkspaceId: typeof p.collabWorkspaceId === 'string' ? p.collabWorkspaceId : null,
            // 对端成员凭据的摘要：校验入站请求用，拿不到原文。
            tokenHash: typeof p.tokenHash === 'string' ? p.tokenHash : null,
            addedAt: typeof p.addedAt === 'string' ? p.addedAt : new Date().toISOString(),
            lastSeenAt: typeof p.lastSeenAt === 'string' ? p.lastSeenAt : null
          }))
      : [],
    settings: {
      phoneFirst: settings.phoneFirst !== false,
      discovery: settings.discovery !== false,
      approvalTimeoutMs: Number.isFinite(settings.approvalTimeoutMs) ? settings.approvalTimeoutMs : base.settings.approvalTimeoutMs,
      questionTimeoutMs: Number.isFinite(settings.questionTimeoutMs) ? settings.questionTimeoutMs : base.settings.questionTimeoutMs,
      planReviewTimeoutMs: Number.isFinite(settings.planReviewTimeoutMs)
        ? settings.planReviewTimeoutMs
        : base.settings.planReviewTimeoutMs,
      collabWorkspaceId: typeof settings.collabWorkspaceId === 'string' ? settings.collabWorkspaceId.trim() : '',
      collabRoot: typeof settings.collabRoot === 'string' ? settings.collabRoot.trim() : '',
      workspaceRoot: typeof settings.workspaceRoot === 'string' ? settings.workspaceRoot.trim() : '',
      embeddedTailscale: settings.embeddedTailscale === true,
      tailscaleAuthKey: typeof settings.tailscaleAuthKey === 'string' ? settings.tailscaleAuthKey.trim() : '',
      tailscaleHostname: typeof settings.tailscaleHostname === 'string' ? settings.tailscaleHostname.trim() : '',
      tailscaleStateDir: typeof settings.tailscaleStateDir === 'string' ? settings.tailscaleStateDir.trim() : ''
    }
  }
}

function digest(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

/**
 * 0.9.21 及更早把组密钥原文写进 `state.json`。这里做一次性迁移（SEC-01）：
 *
 * - `legacySecretHash`：旧共享密钥的摘要，保留它让 0.9.21 成员的入站请求仍然通过；
 * - `selfToken` / `selfTokenHash`：本机自己的成员凭据（出站握手要能用，所以原文只代表本机）；
 * - 删掉 `secret` 原文。
 *
 * 幂等：第二次跑不会再改任何字段。返回 true 表示有变化，调用方必须立刻落盘——
 * 否则下次启动会生成新的 `selfToken`，对端看到的是一个不认识的成员。
 */
export function migrateGroupAuth(state) {
  const group = state?.group
  if (group === null || group === undefined) return false
  let changed = false
  if (typeof group.secret === 'string' && group.secret !== '') {
    if (typeof group.legacySecretHash !== 'string' || group.legacySecretHash === '') {
      group.legacySecretHash = digest(group.secret)
    }
    group.secret = null
    changed = true
  }
  if (typeof group.selfToken !== 'string' || group.selfToken === '') {
    group.selfToken = `dshp_${randomBytes(32).toString('base64url')}`
    changed = true
  }
  if (typeof group.selfTokenHash !== 'string' || group.selfTokenHash === '') {
    group.selfTokenHash = digest(group.selfToken)
    changed = true
  }
  if (group.ownerDeviceId === undefined) {
    group.ownerDeviceId = null
    changed = true
  }
  return changed
}

export async function loadState(file = defaultStatePath()) {
  try {
    const text = await readFile(file, 'utf8')
    return normalizeState(JSON.parse(text))
  } catch (error) {
    if (error && error.code === 'ENOENT') return createDefaultState()
    throw error
  }
}

export async function saveState(state, file = defaultStatePath()) {
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
  await rename(temp, file)
  try {
    await chmod(file, 0o600)
  } catch {
    // Windows ignores POSIX modes; the DSH home is already user-scoped.
  }
}

export function lanAddresses() {
  const out = []
  const interfaces = os.networkInterfaces()
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue
      out.push({ name, address: entry.address, netmask: entry.netmask })
    }
  }
  return out
}
