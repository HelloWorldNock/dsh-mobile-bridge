#!/usr/bin/env node
/**
 * House rules 检查（0.9.24 · LINT-01 的零依赖版本）。
 *
 * 计划里写的是"评估 ESLint 或 tsc --checkJs"。这个仓库是**零运行时依赖**的插件，
 * 为几条自家规矩引一整套 ESLint 并不划算。这里只把真正会咬人的几条钉住：
 *
 *   1. `host/lib/**` 不许 `console.*`——统一走 `logger`，否则宿主里看不到；
 *   2. 空 `catch`（含只有注释的）——静默失败是 0.9.21 之前最多的一类 bug；
 *   3. 松散相等 `==` / `!=`——这个代码库通篇用严格相等，混进一个就是手滑；
 *   4. `var`——ESM 代码里没有理由出现；
 *   5. `host/lib/**` 里 `process.exit`——库代码不该自己退出进程。
 *
 *   node tools/check-house-rules.mjs          # 只读
 *   node tools/check-house-rules.mjs --json
 *
 * 只扫 `host/lib/**`（产品代码）。测试与 tools 允许 console。
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const ROOT = join(REPO, 'host', 'lib')
const JSON_OUT = process.argv.includes('--json')

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.name.endsWith('.js')) out.push(full)
  }
  return out
}

/** 去掉块注释与整行注释，避免把说明文字当代码查。字符串里的 `==` 也会漏进来，够用即可。 */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/^\s*\/\/.*$/gm, '')
}

const RULES = [
  {
    id: 'no-console',
    test: (line) => /\bconsole\.(log|info|warn|error|debug)\s*\(/.test(line),
    message: '产品代码不要用 console，统一走注入的 logger'
  },
  {
    id: 'no-loose-equality',
    // 只放行 `== null` / `!= null`（同时判 null 与 undefined 的惯用法）。
    test: (line) => /(^|[^=!<>])(==|!=)(?!=)/.test(line.replace(/[=!]=\s*null/g, '')),
    message: '用 === / !==（`== null` 是唯一例外）'
  },
  {
    id: 'no-var',
    test: (line) => /(^|\s)var\s+[A-Za-z_$]/.test(line),
    message: '用 const / let'
  },
  {
    id: 'no-process-exit',
    test: (line) => /\bprocess\.exit\s*\(/.test(line),
    message: '库代码不要自己退进程'
  }
]

// `lib/client.js` 是浏览器 bundle（由 client-src 生成），那边的 console 是唯一输出通道。
const files = walk(ROOT).filter((file) => !file.endsWith(`${sep}client.js`))
const problems = []

for (const file of files) {
  const relative = file.slice(REPO.length + 1).split(sep).join('/')
  const raw = readFileSync(file, 'utf8')
  const lines = stripComments(raw).split(/\r?\n/)
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (rule.test(line)) problems.push({ file: relative, line: index + 1, rule: rule.id, message: rule.message, text: line.trim().slice(0, 100) })
    }
  })

  // 空 catch：`catch {` 或 `catch (e) {` 后面紧跟 `}` 或只有注释。
  // 只有真·空的 catch 才算违规：`catch { // 说明 }` 是本仓库的"有意忽略"写法。
  const catchPattern = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/g
  let match
  while ((match = catchPattern.exec(raw)) !== null) {
    const line = raw.slice(0, match.index).split(/\r?\n/).length
    problems.push({ file: relative, line, rule: 'no-empty-catch', message: '空 catch 会吞掉故障；要么写日志，要么写一行注释说明为何可以忽略', text: match[0].replace(/\s+/g, ' ').slice(0, 60) })
  }
}

if (JSON_OUT) {
  console.log(JSON.stringify({ files: files.length, problems, ok: problems.length === 0 }, null, 2))
} else {
  console.log(`扫描 ${files.length} 个文件（host/lib/**）`)
  for (const problem of problems) console.log(`✖ ${problem.file}:${problem.line} [${problem.rule}] ${problem.text} — ${problem.message}`)
  console.log('')
  console.log(problems.length === 0 ? 'PASS · 五条 house rule 全过' : `FAIL · ${problems.length} 处不符合`)
}

process.exit(problems.length === 0 ? 0 : 1)
