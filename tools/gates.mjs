#!/usr/bin/env node
/**
 * 门禁总账：把 docs/TESTING.md 里的 12 道门禁里**能自动跑的那些**一次跑完并出表。
 *
 *   node tools/gates.mjs            # 跑自动项，打印表格；有失败则退出码 1
 *   node tools/gates.mjs --json     # 只输出机器可读结果
 *   node tools/gates.mjs --only G01,G03
 *   node tools/gates.mjs --with-build   # 额外跑 G04（较慢，约 1–2 分钟）
 *
 * 需要真机的 G06/G09/G10/G11 会如实标成 manual（不是失败）。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const argv = process.argv.slice(2)
const JSON_OUT = argv.includes('--json')
const WITH_BUILD = argv.includes('--with-build')
const onlyIndex = argv.indexOf('--only')
const ONLY = onlyIndex >= 0 ? (argv[onlyIndex + 1] ?? '').split(',').map((s) => s.trim()).filter(Boolean) : null

const results = []

function record(id, title, status, detail) {
  results.push({ id, title, status, detail })
  if (!JSON_OUT) {
    const icon = status === 'pass' ? '✔' : status === 'fail' ? '✖' : '·'
    console.log(`${icon} ${id.padEnd(5)} ${title.padEnd(28)} ${detail}`)
  }
}

function shouldRun(id) {
  return ONLY === null || ONLY.includes(id)
}

function runCommand(command, args, options = {}) {
  const isBatch = process.platform === 'win32' && /\.(bat|cmd)$/i.test(command)
  const spawnCommand = isBatch ? 'cmd.exe' : command
  const spawnArgv = isBatch ? ['/c', command, ...args] : args
  const result = spawnSync(spawnCommand, spawnArgv, {
    cwd: options.cwd ?? REPO,
    encoding: 'utf8',
    env: options.env ?? process.env,
    maxBuffer: 64 * 1024 * 1024
  })
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

function summarize(text, pattern) {
  const match = text.match(pattern)
  return match === null ? '' : match[0].trim()
}

// G01 源码与安装包一致
if (shouldRun('G01')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/verify-package.mjs')])
  record('G01', '源码与安装包一致', r.status === 0 ? 'pass' : 'fail', r.status === 0 ? summarize(r.stdout, /PASS · .+/) : summarize(r.stdout + r.stderr, /[^\n]*✖[^\n]*|[^\n]*FAIL[^\n]*/))
}

// G03 Host 语法检查
if (shouldRun('G03')) {
  const r = runCommand(process.execPath, ['scripts/check.mjs'], { cwd: join(REPO, 'host') })
  record('G03', 'Host 语法检查', r.status === 0 ? 'pass' : 'fail', r.status === 0 ? summarize(r.stdout, /checked \d+ host modules/) : '见下方输出')
}

// G02 / G07 / G08 Host 测试（一个套件里覆盖鉴权矩阵与兼容性探针）
if (shouldRun('G02')) {
  const r = runCommand(process.execPath, ['--test'], { cwd: join(REPO, 'host') })
  const counts = r.stdout.match(/ℹ pass (\d+)[\s\S]*?ℹ fail (\d+)[\s\S]*?ℹ skipped (\d+)/)
  const detail = counts === null ? '拿不到统计' : `${counts[1]} 过 / ${counts[2]} 失败 / ${counts[3]} 跳过`
  record('G02', 'Host 测试（含 G07/G08）', r.status === 0 ? 'pass' : 'fail', detail)
  if (r.status !== 0 && !JSON_OUT) {
    console.log(r.stdout.split('\n').filter((line) => line.includes('✖')).slice(0, 5).join('\n'))
  }
}

// G05 签名验证
if (shouldRun('G05')) {
  const r = runCommand('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(REPO, 'tools/verify-apk-signature.ps1')])
  record('G05', 'APK 签名验证', r.status === 0 ? 'pass' : 'fail', r.status === 0 ? summarize(r.stdout, /PASS：.+|✔ [^\n]+/) : '未签名或校验失败')
}

// G21 House rules（0.9.24 · LINT-01 零依赖版本）
// product 代码不许 console / 松散相等 / var / process.exit；空 catch 必须写清为何可忽略。
if (shouldRun('G21')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-house-rules.mjs')])
  record('G21', 'House rules', r.status === 0 ? 'pass' : 'fail', r.status === 0 ? summarize(r.stdout, /PASS · .+/) : '有代码不符合 house rules')
}
// G20 诊断包脱敏自检（0.9.24 · 计划 §7.4）
// 生成一份诊断包并断言里面没有凭据样式与本机用户目录——诊断包本身不能变成泄漏面。
if (shouldRun('G20')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/diagnose.mjs'), '--check'])
  record('G20', '诊断包脱敏', r.status === 0 ? 'pass' : 'fail', r.status === 0 ? summarize(r.stdout, /PASS · .+/) : '诊断包里还有敏感内容')
}
// G19 文档站内链接（0.9.24 · 文档交付前必过）
if (shouldRun('G19')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-doc-links.mjs')])
  record(
    'G19',
    '文档站内链接',
    r.status === 0 ? 'pass' : 'fail',
    r.status === 0 ? summarize(r.stdout, /检查了 \d+ 篇文档里的 \d+ 条站内链接/) : '有链接指向不存在的文件或锚点'
  )
}

// G18 导入解析（0.9.24 · LINT-01 最小版本）
// `node --check` 只查语法：相对路径写错、或者 host 侧误用裸模块名，
// 只有真跑到那一行才会崩。这条在门禁里提前拦。
if (shouldRun('G18')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-imports.mjs')])
  record(
    'G18',
    '导入解析检查',
    r.status === 0 ? 'pass' : 'fail',
    r.status === 0 ? summarize(r.stdout, /检查了 \d+ 个文件里的 \d+ 条导入/) : '有导入指向不存在的文件或裸模块'
  )
}

// G17 文档计数一致性（0.9.24 · DOC-02）
// 只做静态比对：README / TESTING / ROADMAP / HANDOFF / API 里写死的用例数与模块数，
// 必须等于 `host/test/**` 与 `android/app/src/test/**` 里实际存在的用例数。
if (shouldRun('G17')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-doc-counts.mjs')])
  record(
    'G17',
    '文档计数一致性',
    r.status === 0 ? 'pass' : 'fail',
    r.status === 0 ? summarize(r.stdout, /静态计数：.+/u) : '文档里的用例数/模块数与代码不一致'
  )
}

// G16 发布物硬门禁（v0.9.22 · REL-01/REL-02）
// 必需产物清单 + SHA256SUMS 覆盖 + 三个 release 包签名证书一致 + 版本号/versionCode。
// 0.9.21 之前只验 debug 包、sums 少一行也能发版，这条门禁就是补那两个洞。
if (shouldRun('G16')) {
  const version = JSON.parse(readFileSync(join(REPO, 'host/package.json'), 'utf8')).version
  if (!existsSync(join(REPO, 'dist', `SHA256SUMS-${version}.txt`))) {
    record('G16', '发布物硬门禁', 'manual', `dist 里没有 v${version} 的产物（先跑打包/构建）`)
  } else {
    const r = runCommand(process.execPath, [join(REPO, 'tools/verify-release.mjs')])
    record(
      'G16',
      '发布物硬门禁',
      r.status === 0 ? 'pass' : 'fail',
      r.status === 0 ? summarize(r.stdout, /PASS · .+/) : '必需产物 / 哈希 / 签名 / 版本号有不通过项'
    )
  }
}

// G04 Android 构建（慢，默认跳过）
if (shouldRun('G04')) {
  if (!WITH_BUILD) {
    record('G04', 'Android 构建', 'manual', '加 --with-build 才跑（约 1–2 分钟）')
  } else {
    const gradle = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
    const projectDir = existsSync('C:\\dshproj\\android') ? 'C:\\dshproj\\android' : join(REPO, 'android')
    const env = {
      ...process.env,
      JAVA_HOME: join(REPO, '.toolchain/jdk-17'),
      ANDROID_HOME: join(REPO, '.toolchain/android-sdk'),
      GRADLE_USER_HOME: process.env.GRADLE_USER_HOME ?? 'C:\\dshgh'
    }
    const r = runCommand(gradle, [':app:assembleDebug', '--console=plain', '--no-daemon'], { cwd: projectDir, env })
    record('G04', 'Android 构建', r.status === 0 ? 'pass' : 'fail', r.status === 0 ? 'assembleDebug 成功' : '构建失败')
  }
}

// G13 契约漂移
if (shouldRun('G13')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-api-doc.mjs')])
  record(
    'G13',
    'API 契约漂移',
    r.status === 0 ? 'pass' : 'fail',
    r.status === 0 ? summarize(r.stdout, /契约一致：\d+ 个 body 字段.*/) : '有 body 字段没写进 docs/API.md'
  )
}

// G14 路由级漂移
if (shouldRun('G14')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-api-routes.mjs')])
  record(
    'G14',
    '路由级契约漂移',
    r.status === 0 ? 'pass' : 'fail',
    r.status === 0 ? summarize(r.stdout, /✔ 路由级契约双向一致|代码侧：.*/) : '有路由没登记或文档里的路由代码接不住'
  )
}

// G15 凭据契约
if (shouldRun('G15')) {
  const r = runCommand(process.execPath, [join(REPO, 'tools/check-security-doc.mjs')])
  record(
    'G15',
    '凭据契约漂移',
    r.status === 0 ? 'pass' : 'fail',
    r.status === 0 ? summarize(r.stdout, /✔ 凭据契约一致.*|代码里实现了.*/) : '凭据前缀与 SECURITY.md 不一致'
  )
}

// G12 发布信息一致性（版本三处 + Note 存在 + contrib 指向当前版本）
if (shouldRun('G12')) {
  try {
    const manifest = JSON.parse(readFileSync(join(REPO, 'host/package.json'), 'utf8')).version
    const indexJs = readFileSync(join(REPO, 'host/lib/index.js'), 'utf8')
    const gradle = readFileSync(join(REPO, 'android/app/build.gradle.kts'), 'utf8')
    const noteExists = existsSync(join(REPO, 'docs', `RELEASE-${manifest}.md`))
    const market = readFileSync(join(REPO, 'contrib/dshmarket/plugins.json'), 'utf8')
    const problems = []
    if (!indexJs.includes(`'${manifest}'`)) problems.push('lib/index.js 的 VERSION 不一致')
    if (!gradle.includes(`versionName = "${manifest}"`)) problems.push('build.gradle.kts 的 versionName 不一致')
    if (!noteExists) problems.push(`缺 docs/RELEASE-${manifest}.md`)
    if (!market.includes(manifest)) problems.push('contrib 没指向当前版本')
    record('G12', '发布信息一致', problems.length === 0 ? 'pass' : 'fail', problems.length === 0 ? `v${manifest} · 三处一致 · Note 在 · contrib 已指` : problems.join('；'))
  } catch (error) {
    record('G12', '发布信息一致', 'fail', String(error?.message ?? error))
  }
}

// 需要真机的门禁：如实标注
for (const [id, title] of [
  ['G06', '真机凭据保护'],
  ['G09', '真机主链路'],
  ['G10', '网络切换'],
  ['G11', '后台运行']
]) {
  if (!shouldRun(id)) continue
  record(id, title, 'manual', '需要真机（见 ACCEPTANCE-0.8.9.md 的矩阵）')
}

if (shouldRun('G04b')) {
  record('G04b', 'Release 构建', existsSync(join(REPO, 'android/keystore.properties')) ? 'manual' : 'manual', existsSync(join(REPO, 'android/keystore.properties')) ? '有密钥：可跑 :app:assembleRelease' : '缺 android/keystore.properties：先跑 tools/make-keystore.ps1')
}

const passed = results.filter((item) => item.status === 'pass').length
const failed = results.filter((item) => item.status === 'fail').length
const manual = results.filter((item) => item.status === 'manual').length

if (JSON_OUT) {
  console.log(JSON.stringify({ passed, failed, manual, results }, null, 2))
} else {
  console.log('')
  console.log(`门禁总账：${passed} 通过 / ${failed} 失败 / ${manual} 需人工`)
}
process.exit(failed > 0 ? 1 : 0)
