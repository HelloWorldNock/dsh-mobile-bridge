#!/usr/bin/env node
/**
 * 文档数字一致性（0.9.24 · DOC-02）。
 *
 * 起因：用例数在 README / TESTING / ROADMAP / HANDOFF / API 五处各写一遍，
 * 0.9.21 时出现了 185 / 189 / 192 / 182 四个互相矛盾的数字，交接时根本不知道该信哪个。
 *
 * 这个脚本不"跑测试"（那太慢），而是**静态数**测试用例，再逐条核对文档里写死的数字：
 *
 *   - Host：`host/test/**\/*.test.js` 里 `test(` 的个数；
 *   - Android：`android/app/src/test/**\/*.kt` 里 `@Test` 的个数；
 *   - 模块数：`host/lib/**\/*.js` 的文件数。
 *
 *   node tools/check-doc-counts.mjs          # 有漂移 → 退出码 1 并列出差异
 *   node tools/check-doc-counts.mjs --json
 *
 * 只读，不写任何文件。数字对不上时，改文档（或改测试）后重跑即可。
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const JSON_OUT = process.argv.includes('--json')

function walk(dir, filter, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, filter, out)
    else if (filter(entry.name)) out.push(full)
  }
  return out
}

function countMatches(files, pattern) {
  let total = 0
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    total += (text.match(pattern) ?? []).length
  }
  return total
}

const hostTestFiles = walk(join(REPO, 'host', 'test'), (name) => name.endsWith('.test.js'))
const androidTestFiles = walk(join(REPO, 'android', 'app', 'src', 'test'), (name) => name.endsWith('.kt'))
const hostModules = walk(join(REPO, 'host', 'lib'), (name) => name.endsWith('.js'))
const kotlinMainFiles = walk(join(REPO, 'android', 'app', 'src', 'main'), (name) => name.endsWith('.kt'))

const counts = {
  host: countMatches(hostTestFiles, /^\s*(?:await\s+)?test\(/gm),
  android: countMatches(androidTestFiles, /^\s*@Test\b/gm),
  modules: hostModules.length,
  hostFiles: hostTestFiles.length,
  androidFiles: androidTestFiles.length,
  // HANDOFF 里那句是"全部 .kt"（主源 + 测试），不是只有测试文件。
  androidAllFiles: androidTestFiles.length + kotlinMainFiles.length
}
// 集成用例默认跳过（test/integration/prompt.test.js 里那一条），所以"过"= 总数 - 1。
counts.hostPass = counts.host - 1
counts.hostSkip = 1

const checks = []
function expect(file, label, pattern, pick) {
  const text = readFileSync(join(REPO, file), 'utf8')
  const match = text.match(pattern)
  if (match === null) {
    checks.push({ file, label, ok: false, got: null, want: null, note: '没找到这句话（文档结构变了？）' })
    return
  }
  const picked = pick(match)
  const ok = Object.entries(picked).every(([key, value]) => value === counts[key])
  checks.push({ file, label, ok, got: picked, want: picked, note: ok ? '' : `期望 ${JSON.stringify(Object.fromEntries(Object.keys(picked).map((k) => [k, counts[k]])))}` })
}

expect('README.md', 'node --test 例数', /node --test\s+#\s*(\d+) 例/, (m) => ({ host: Number(m[1]) }))
expect('README.md', 'Android 数据层例数', /Android 数据层\s*(\d+) 例/, (m) => ({ android: Number(m[1]) }))
expect('docs/TESTING.md', 'Host 例数/通过/跳过/模块数', /\*\*(\d+) 例（(\d+) 过 \+ (\d+) 跳过）\*\*，(\d+) 个模块/, (m) => ({
  host: Number(m[1]),
  hostPass: Number(m[2]),
  hostSkip: Number(m[3]),
  modules: Number(m[4])
}))
expect('docs/TESTING.md', 'Android 例数', /test-android\.ps1`?\s*\|\s*\*\*(\d+) 例\*\*/, (m) => ({ android: Number(m[1]) }))
expect('docs/ROADMAP-STATUS.md', '基线 Host 例数/模块数', /host\s*:\s*(\d+) 模块 \/ (\d+) 例（(\d+) 过 \+ (\d+) 集成用例默认跳过）/, (m) => ({
  modules: Number(m[1]),
  host: Number(m[2]),
  hostPass: Number(m[3]),
  hostSkip: Number(m[4])
}))
expect('docs/ROADMAP-STATUS.md', '基线 Android 例数', /android\s*:\s*(\d+) 例/, (m) => ({ android: Number(m[1]) }))
expect('docs/API.md', '实测基准 模块数/用例数/Android 例数', /`host`\s*(\d+) 个模块、(\d+) 个用例（\d+ 过 \+ \d+ 条集成用例默认跳过）；Android (\d+) 例/, (m) => ({
  modules: Number(m[1]),
  host: Number(m[2]),
  android: Number(m[3])
}))
expect('docs/HANDOFF.md', '模块数', /(\d+) 个模块 [\d,]+ 行/, (m) => ({ modules: Number(m[1]) }))
expect('docs/HANDOFF.md', 'Kotlin 文件数（全部）', /(\d+) 个 `\.kt`/, (m) => ({ androidAllFiles: Number(m[1]) }))
expect('docs/HANDOFF.md', 'host/test 文件数与例数', /(\d+) 个文件、(\d+) 个用例（(\d+) 过 \+ (\d+) 条集成用例默认跳过/, (m) => ({
  hostFiles: Number(m[1]),
  host: Number(m[2]),
  hostPass: Number(m[3]),
  hostSkip: Number(m[4])
}))

const failures = checks.filter((item) => !item.ok)

if (JSON_OUT) {
  console.log(JSON.stringify({ counts, checks, ok: failures.length === 0 }, null, 2))
} else {
  console.log(`静态计数：host ${counts.host} 例（${counts.hostPass} 过 + ${counts.hostSkip} 跳过，${counts.hostFiles} 文件）`
    + ` · Android ${counts.android} 例（${counts.androidFiles} 文件）· host 模块 ${counts.modules}`)
  console.log('')
  for (const item of checks) {
    console.log(`${item.ok ? '✔' : '✖'} ${item.file.padEnd(22)} ${item.label}${item.note === '' ? '' : ` — ${item.note}`}`)
  }
  console.log('')
  if (failures.length === 0) {
    console.log('PASS · 文档里的测试计数与代码一致')
  } else {
    console.log(`FAIL · ${failures.length} 处不一致，改文档或改测试后重跑`)
  }
}

process.exit(failures.length === 0 ? 0 : 1)
