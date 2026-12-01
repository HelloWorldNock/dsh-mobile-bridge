#!/usr/bin/env node
/**
 * 发布物硬门禁（v0.9.22 · REL-01 / REL-02）。
 *
 * 0.9.21 之前的问题：
 *   1. `release.mjs` 的签名门禁只校验 **debug** 包，真正发出去的 release 三包从没验过；
 *   2. `dist/SHA256SUMS-0.9.21.txt` 少了 tsnode 一行，却照样发了版。
 *
 * 这个脚本把两件事一起钉住：
 *   - 必需产物清单（tgz / 三个 debug / 三个 release / tsnode / SHA256SUMS）一个都不能少；
 *   - 清单必须**恰好**覆盖必需产物（多一个、少一个、哈希不符、版本不符都失败）；
 *   - 三个 release APK 逐一 `apksigner verify`，证书 DN 与 SHA-256 指纹必须一致；
 *   - 三个 release APK 的 package / versionName / versionCode 必须等于本次发布版本。
 *
 *   node tools/verify-release.mjs            # 校验 dist/ 里当前版本（host/package.json）的产物
 *   node tools/verify-release.mjs --json     # 机器可读
 *
 * 只读：不写任何文件。缺 apksigner / aapt2 时如实失败（不做"跳过即通过"）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const DIST = join(REPO, 'dist')
const JSON_OUT = process.argv.includes('--json')

const problems = []
const notes = []
const checks = []

function fail(message) {
  problems.push(message)
}

function note(message) {
  notes.push(message)
}

function check(id, ok, detail) {
  checks.push({ id, ok, detail })
  if (!ok) fail(`${id}: ${detail}`)
  if (!JSON_OUT) console.log(`${ok ? '✔' : '✖'} ${id.padEnd(4)} ${detail}`)
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function tool(name) {
  const sdk = join(REPO, '.toolchain', 'android-sdk', 'build-tools')
  if (!existsSync(sdk)) return null
  for (const version of readdirSync(sdk).sort().reverse()) {
    const candidate = join(sdk, version, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

function run(command, args) {
  const isBatch = process.platform === 'win32' && /\.(bat|cmd)$/i.test(command)
  const spawnCommand = isBatch ? 'cmd.exe' : command
  const spawnArgv = isBatch ? ['/c', command, ...args] : args
  const result = spawnSync(spawnCommand, spawnArgv, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      JAVA_HOME: join(REPO, '.toolchain', 'jdk-17'),
      PATH: `${join(REPO, '.toolchain', 'jdk-17', 'bin')};${process.env.PATH ?? ''}`
    }
  })
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

/**
 * apksigner 走 java -jar，不走 .bat：
 * 仓库路径含中文和空格，`cmd /c "...\apksigner.bat"` 会在空格处把路径截断
 * （报 `'F:\AgentWorkProject\TS7' is not recognized`）。
 */
function runApksigner(file) {
  if (apksignerJar === null) return { status: 1, stdout: '', stderr: 'apksigner.jar 未找到' }
  const java = join(REPO, '.toolchain', 'jdk-17', 'bin', 'java.exe')
  return run(java, ['-jar', apksignerJar, 'verify', '--print-certs', file])
}

const version = JSON.parse(readFileSync(join(REPO, 'host', 'package.json'), 'utf8')).version
const gradle = readFileSync(join(REPO, 'android', 'app', 'build.gradle.kts'), 'utf8')
const gradleCode = Number((gradle.match(/versionCode\s*=\s*(\d+)/) ?? [])[1] ?? 0)
const gradleName = (gradle.match(/versionName\s*=\s*"([^"]+)"/) ?? [])[1] ?? ''

const required = [
  `dsh-mobile-bridge-${version}.tgz`,
  `TS7-DSH-Remote-${version}-debug.apk`,
  `TS7-DSH-Remote-${version}-arm64-v8a-debug.apk`,
  `TS7-DSH-Remote-${version}-x86_64-debug.apk`,
  `TS7-DSH-Remote-${version}-arm64-v8a-release.apk`,
  `TS7-DSH-Remote-${version}-x86_64-release.apk`,
  `TS7-DSH-Remote-${version}-release.apk`,
  'tsnode-windows-amd64.exe'
]
const sumsName = `SHA256SUMS-${version}.txt`

if (!JSON_OUT) {
  console.log(`发布物门禁 · v${version}（versionCode ${gradleCode}）`)
  console.log('')
}

// ---- 1. 版本号三处一致 ----
check(
  'R01',
  gradleName === version,
  gradleName === version ? `build.gradle.kts versionName=${gradleName}` : `build.gradle.kts versionName=${gradleName} ≠ ${version}`
)

// ---- 2. 必需产物逐个存在 ----
for (const name of required) {
  const file = join(DIST, name)
  check('R02', existsSync(file), existsSync(file) ? `${name} ${readFileSync(file).length} B` : `缺 ${name}`)
}

// ---- 3. SHA256SUMS 恰好覆盖必需产物，且哈希一致 ----
const sumsPath = join(DIST, sumsName)
if (!existsSync(sumsPath)) {
  check('R03', false, `缺 ${sumsName}`)
} else {
  const entries = new Map()
  for (const line of readFileSync(sumsPath, 'utf8').split(/\r?\n/)) {
    const match = /^([0-9a-f]{64})\s{2}(.+)$/.exec(line.trim())
    if (match !== null) entries.set(match[2], match[1])
  }
  const missing = required.filter((name) => !entries.has(name))
  const extra = [...entries.keys()].filter((name) => !required.includes(name))
  check('R03', missing.length === 0 && extra.length === 0, missing.length === 0 && extra.length === 0
    ? `${sumsName} 覆盖全部 ${required.length} 个必需产物`
    : `缺 ${missing.join(', ') || '—'}；多 ${extra.join(', ') || '—'}`)

  const mismatched = []
  for (const [name, digest] of entries) {
    const file = join(DIST, name)
    if (!existsSync(file)) continue
    if (sha256(file) !== digest) mismatched.push(name)
  }
  check('R04', mismatched.length === 0, mismatched.length === 0 ? '清单哈希与文件一致' : `哈希不符：${mismatched.join(', ')}`)
}

// ---- 4. 三个 release APK：签名 + 证书一致 ----
const apksigner = tool('apksigner.bat')
const apksignerJar =
  apksigner === null ? null : existsSync(join(dirname(apksigner), 'lib', 'apksigner.jar')) ? join(dirname(apksigner), 'lib', 'apksigner.jar') : null
const aapt2 = tool('aapt2.exe')
const releaseApks = required.filter((name) => name.endsWith('-release.apk'))
const certs = new Map()

if (apksigner === null) {
  check('R05', false, '找不到 apksigner（.toolchain/android-sdk/build-tools/*）')
} else {
  for (const name of releaseApks) {
    const file = join(DIST, name)
    if (!existsSync(file)) {
      check('R05', false, `${name} 不存在，无法验签`)
      continue
    }
    const result = runApksigner(file)
    const dn = (result.stdout.match(/certificate DN:\s*(.+)/) ?? [])[1]?.trim() ?? ''
    const fingerprint = (result.stdout.match(/certificate SHA-256 digest:\s*([0-9a-f]+)/) ?? [])[1] ?? ''
    const ok = result.status === 0 && dn !== '' && fingerprint !== ''
    check('R05', ok, ok ? `${name} 已签名（${dn}）` : `${name} 未通过 apksigner：${(result.stderr || result.stdout).split('\n')[0]}`)
    if (ok) certs.set(name, { dn, fingerprint })
  }
  const distinct = new Set([...certs.values()].map((item) => `${item.dn}|${item.fingerprint}`))
  check(
    'R06',
    certs.size === releaseApks.length && distinct.size === 1,
    certs.size === releaseApks.length && distinct.size === 1
      ? `三包同一证书：${[...certs.values()][0]?.fingerprint.slice(0, 16)}…`
      : `证书不一致或缺失（${[...distinct].map((item) => item.split('|')[0]).join(' / ') || '无'}）`
  )
}

// ---- 5. 三个 release APK 的 package / versionName / versionCode ----
if (aapt2 === null) {
  check('R07', false, '找不到 aapt2（.toolchain/android-sdk/build-tools/*）')
} else {
  for (const name of releaseApks) {
    const file = join(DIST, name)
    if (!existsSync(file)) continue
    const result = run(aapt2, ['dump', 'badging', file])
    const line = (result.stdout.match(/package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/) ?? [])
    const [, pkg, code, ver] = line
    const ok = pkg === 'com.ts7.dshremote' && Number(code) === gradleCode && ver === version
    check(
      'R07',
      ok,
      ok ? `${name} → ${pkg} ${ver} (${code})` : `${name} → ${pkg ?? '?'} ${ver ?? '?'} (${code ?? '?'}) 与期望 ${version}/${gradleCode} 不符`
    )
  }
}

// ---- 6. tsnode 二进制大小下限（防止把空文件当产物发出去）----
const tsnode = join(DIST, 'tsnode-windows-amd64.exe')
if (existsSync(tsnode)) {
  const size = readFileSync(tsnode).length
  check('R08', size > 10 * 1024 * 1024, size > 10 * 1024 * 1024 ? `tsnode ${(size / 1048576).toFixed(1)} MB` : `tsnode 只有 ${size} B，疑似占位文件`)
}

if (JSON_OUT) {
  console.log(JSON.stringify({ version, versionCode: gradleCode, ok: problems.length === 0, checks, notes, problems }, null, 2))
} else {
  console.log('')
  if (problems.length === 0) {
    console.log(`PASS · v${version} 的 ${checks.length} 项发布物检查全部通过`)
  } else {
    console.log(`FAIL · ${problems.length} 项不通过：`)
    for (const problem of problems) console.log(`  - ${problem}`)
  }
  for (const item of notes) console.log(`  · ${item}`)
}
process.exit(problems.length === 0 ? 0 : 1)
