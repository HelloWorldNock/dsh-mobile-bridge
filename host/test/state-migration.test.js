import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadState, migrateGroupAuth, saveState } from '../lib/state.js'

function tempStatePath() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-state-mig-'))
  return { dir, file: join(dir, 'state.json') }
}

test('migrates a legacy plaintext group secret into a hash and survives reload', async () => {
  const { dir, file } = tempStatePath()
  try {
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        deviceId: 'HOSTA',
        hostName: 'PC-A',
        devices: [],
        peers: [],
        settings: {},
        group: { id: 'grp_1', name: '设计组', secret: 'dshg_legacy_plaintext', createdAt: '2026-01-01T00:00:00.000Z' }
      })
    )

    const state = await loadState(file)
    assert.equal(state.group.secret, 'dshg_legacy_plaintext', '加载时先保留原值，迁移才处理')

    const changed = migrateGroupAuth(state)
    assert.equal(changed, true)
    assert.equal(state.group.secret, null, '迁移后不留原文')
    assert.match(state.group.legacySecretHash, /^[0-9a-f]{64}$/, '旧共享密钥只留摘要')
    assert.match(state.group.selfToken, /^dshp_[A-Za-z0-9_-]+$/, '生成本机成员凭据')
    assert.match(state.group.selfTokenHash, /^[0-9a-f]{64}$/)

    await saveState(state, file)
    const reloaded = await loadState(file)
    assert.equal(reloaded.group.id, 'grp_1')
    assert.equal(reloaded.group.secret, null, '落盘后重新加载也不能有原文')
    assert.equal(reloaded.group.selfToken, state.group.selfToken, '重启后凭据不变')
    assert.equal(reloaded.group.selfTokenHash, state.group.selfTokenHash)
    assert.equal(reloaded.group.legacySecretHash, state.group.legacySecretHash)

    assert.equal(migrateGroupAuth(reloaded), false, '幂等：第二次不再改动')
    assert.equal(reloaded.group.selfToken, state.group.selfToken)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('generates credentials for a group that has no credential fields at all', async () => {
  const { dir, file } = tempStatePath()
  try {
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        deviceId: 'HOSTA',
        hostName: 'PC-A',
        devices: [],
        peers: [],
        settings: {},
        group: { id: 'grp_2', name: '空组', createdAt: '2026-01-01T00:00:00.000Z' }
      })
    )
    const state = await loadState(file)
    assert.equal(migrateGroupAuth(state), true)
    assert.match(state.group.selfToken, /^dshp_/)
    assert.equal(state.group.legacySecretHash, null, '没有旧密钥就不造摘要')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('refuses to silently reset a corrupt state file', async () => {
  const { dir, file } = tempStatePath()
  try {
    writeFileSync(file, '{ this is not json')
    await assert.rejects(() => loadState(file), (error) => error instanceof SyntaxError)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
