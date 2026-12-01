#!/usr/bin/env node
/**
 * 一键诊断包（0.9.24 · 计划 §7.4）。
 *
 * 目的：把"版本 / 宿主兼容性 / 组与设备概况 / 设置 / 最近日志"收成一份能直接贴给维护者的文本，
 * 并且**在生成时就脱敏**——不输出 token、组凭据、tailnet 密钥与本机用户目录。
 *
 *   node tools/diagnose.mjs                 # 打印到 stdout
 *   node tools/diagnose.mjs --out <path>    # 写文件
 *   node tools/diagnose.mjs --check         # 生成后自检：输出里不得出现凭据样式
 *
 * 只读：不写项目文件（--out 由调用方指定路径）。宿主没起也能跑，那部分标"不可达"。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const argv = process.argv.slice(2)
const CHECK = argv.includes('--check')
const outIndex = argv.indexOf('--out')
const OUT = outIndex >= 0 ? resolve(argv[outIndex + 1] ?? '') : null
const BASE = process.env.DSH_BRIDGE_URL ?? 'http://127.0.0.1:48123'
const HOME = os.homedir()

const SECRET_PATTERNS = [
  /\b(?:dshm|dshp|dshg)_[A-Za-z0-9_-]{8,}/g,
  /\btskey-[A-Za-z0-9-]{8,}/g,
  /"?(?:tokenHash|selfToken|secret|authKey)"?\s*[:=]\s*"[^"]{8,}"/gi
]

/** 脱敏：凭据样式、用户目录、Windows 用户路径一律替换成占位符。 */
function redact(text) {
  let value = String(text ?? '')
  for (const pattern of SECRET_PATTERNS) value = value.replace(pattern, '<REDACTED>')
  value = value.replace(new RegExp(escapeRegExp(HOME), 'gi'), '<HOME>')
  value = value.replace(/[A-Za-z]:\\Users\\[^\\\s"']+/gi, '<HOME>')
  value = value.replace(/\/home\/[^/\s"']+/g, '<HOME>')
  return value
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function getJson(pathname) {
  try {
    const response = await fetch(BASE + pathname, { signal: AbortSignal.timeout(3000) })
    if (!response.ok) return { ok: false, status: response.status }
    return { ok: true, body: await response.json() }
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error) }
  }
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function stateSummary() {
  const file = join(HOME, '.dsh', 'storages', 'mobile-bridge', 'state.json')
  if (!existsSync(file)) return ['state.json: 不存在（还没配对过）']
  try {
    const state = JSON.parse(readFileSync(file, 'utf8'))
    const devices = Array.isArray(state.devices) ? state.devices : []
    const peers = Array.isArray(state.peers) ? state.peers : []
    const group = state.group
    const settings = state.settings ?? {}
    return [
      `devices           : ${devices.length} 台（已撤销 ${devices.filter((d) => d.revokedAt !== null).length}）`,
      `group             : ${group === null ? '未加入' : `id=${group.id} 成员凭据=${typeof group.selfToken === 'string' && group.selfToken !== '' ? '有' : '无'} 旧密钥摘要=${typeof group.legacySecretHash === 'string' ? '有' : '无'}`}`,
      `peers             : ${peers.length} 台（${peers.map((p) => p.deviceId).join(', ') || '—'}）`,
      `settings.collabRoot: ${redact(settings.collabRoot || '（空）')}`,
      `settings.workspace : ${redact(settings.workspaceRoot || '（空）')}`,
      `settings.tailscale : embedded=${settings.embeddedTailscale === true} hostname=${settings.tailscaleHostname || '（空）'} authKey=${settings.tailscaleAuthKey ? '有（已脱敏）' : '无'}`
    ]
  } catch (error) {
    return [`state.json 解析失败：${String(error?.message ?? error)}`]
  }
}

function logTail(lines = 60) {
  const file = join(HOME, '.dsh', 'storages', 'mobile-bridge', 'logs', 'bridge.log')
  if (!existsSync(file)) return ['（没有日志文件）']
  try {
    const all = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)
    return all.slice(-lines).map(redact)
  } catch (error) {
    return [`读日志失败：${String(error?.message ?? error)}`]
  }
}

async function main() {
  const pkg = JSON.parse(readFileSync(join(REPO, 'host', 'package.json'), 'utf8'))
  const gradle = readFileSync(join(REPO, 'android', 'app', 'build.gradle.kts'), 'utf8')
  const versionName = (gradle.match(/versionName\s*=\s*"([^"]+)"/) ?? [])[1] ?? '?'
  const versionCode = (gradle.match(/versionCode\s*=\s*(\d+)/) ?? [])[1] ?? '?'
  const health = await getJson('/health')
  const setup = await getJson('/api/setup/state')
  const dirty = git(['status', '--porcelain']).split('\n').filter(Boolean).length

  const lines = []
  lines.push('# TS7 DSH Remote 诊断包')
  lines.push('')
  lines.push(`生成时间          : ${new Date().toISOString()}`)
  lines.push(`系统              : ${os.type()} ${os.release()} / node ${process.version}`)
  lines.push(`仓库              : ${redact(REPO)}`)
  lines.push(`git               : ${git(['rev-parse', '--short', 'HEAD']) || '?'}（${git(['rev-parse', '--abbrev-ref', 'HEAD']) || '?'}，未提交改动 ${dirty} 个）`)
  lines.push(`版本              : host ${pkg.version} / android ${versionName} (${versionCode})`)
  lines.push('')
  lines.push('## 桥接')
  if (health.ok) {
    lines.push(`/health           : ${health.body.ok === true ? 'ok' : '异常'} version=${health.body.version} deviceId=${health.body.deviceId}`)
  } else {
    lines.push(`/health           : 不可达（${health.error ?? `HTTP ${health.status}`}）`)
  }
  if (setup.ok) {
    const compat = setup.body.compatibility ?? null
    lines.push(`兼容性探针        : ${compat === null ? '未运行' : `ok=${compat.ok} ${compat.summary ?? ''}`}`)
    if (Array.isArray(compat?.problems) && compat.problems.length > 0) {
      for (const problem of compat.problems) lines.push(`  - 缺必需：${redact(problem)}`)
    }
    lines.push(`端口 / 在线手机   : ${setup.body.port ?? '?'} / ${setup.body.clients ?? '?'}`)
    const ts = setup.body.tailscale ?? null
    lines.push(`内嵌 tailnet      : ${ts === null ? '未启用' : `phase=${ts.phase ?? '?'} ip=${ts.ip4 || '—'}`}`)
  } else {
    lines.push(`/api/setup/state  : 不可达（${setup.error ?? `HTTP ${setup.status}`}）`)
  }
  lines.push('')
  lines.push('## 运行状态（来自 state.json，只列数量与有无）')
  for (const line of stateSummary()) lines.push(line)
  lines.push('')
  lines.push('## 最近日志（已脱敏）')
  for (const line of logTail(60)) lines.push(line)
  lines.push('')

  const text = redact(lines.join('\n'))

  if (OUT !== null) {
    writeFileSync(OUT, text, 'utf8')
    console.log(`诊断包已写入 ${redact(OUT)}（${text.length} 字节）`)
  } else {
    console.log(text)
  }

  if (CHECK) {
    const leaks = []
    for (const pattern of SECRET_PATTERNS) {
      pattern.lastIndex = 0
      const hit = text.match(pattern)
      if (hit !== null) leaks.push(hit.slice(0, 3).join(', '))
    }
    if (text.includes(HOME)) leaks.push('未脱敏的用户目录')
    if (leaks.length > 0) {
      console.log(`FAIL · 诊断包里还有敏感内容：${leaks.join(' / ')}`)
      process.exit(1)
    }
    console.log('PASS · 诊断包已脱敏（无凭据样式、无用户目录）')
  }
}

main().catch((error) => {
  console.log(`ERR ${String(error?.message ?? error)}`)
  process.exit(1)
})
