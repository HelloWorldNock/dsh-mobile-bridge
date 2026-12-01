#!/usr/bin/env node
/**
 * 导入解析检查（0.9.24 · LINT-01 的最小版本）。
 *
 * Host 侧是零运行时依赖的 ESM：任何 `import x from 'pkg'`（非 `node:` 前缀）都意味着
 * 插件在用户机器上会直接 `ERR_MODULE_NOT_FOUND`——而 `node --check` 只查语法，查不出这个。
 * 相对导入写错路径同理：只有真的跑到那一行才会炸。
 *
 * 这个脚本做两件事：
 *   1. `host/**\/*.js` 里所有静态 import / export-from / 动态 import() 的相对路径必须存在；
 *   2. 裸模块名只允许 `node:` 前缀（host 没有 dependencies）。
 *
 *   node tools/check-imports.mjs          # 只读，不写文件
 *   node tools/check-imports.mjs --json
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const JSON_OUT = process.argv.includes('--json')

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) out.push(full)
  }
  return out
}

const roots = [join(REPO, 'host', 'lib'), join(REPO, 'host', 'test'), join(REPO, 'host', 'scripts'), join(REPO, 'tools')]
const files = roots.filter((dir) => existsSync(dir)).flatMap((dir) => walk(dir))

// import ... from 'x' / export ... from 'x' / import('x')
const SPECIFIER = /(?:^|\n)\s*(?:import|export)\s[^\n]*?from\s+['"]([^'"]+)['"]|(?:^|\n)\s*import\s+['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g

const problems = []
let checked = 0

function resolveRelative(fromFile, specifier) {
  const base = resolve(dirname(fromFile), specifier)
  const candidates = [base, `${base}.js`, `${base}.mjs`, join(base, 'index.js')]
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null
}

/** 注释里也会出现 import 字样（本文件的开头就有一句），先剥掉块注释与整行行注释。 */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

for (const file of files) {
  const text = stripComments(readFileSync(file, 'utf8'))
  for (const match of text.matchAll(SPECIFIER)) {
    const specifier = match[1] ?? match[2] ?? match[3]
    if (specifier === undefined) continue
    checked += 1
    const relative = file.slice(REPO.length + 1).split(sep).join('/')
    if (specifier.startsWith('.')) {
      if (resolveRelative(file, specifier) === null) {
        problems.push({ file: relative, specifier, reason: '相对导入指向的文件不存在' })
      }
      continue
    }
    if (specifier.startsWith('node:')) continue
    if (specifier.startsWith('file:')) continue
    // host 侧没有 dependencies；tools/ 下允许（例如从 npm 全局装的工具不会走到这里）
    if (!relative.startsWith('tools/')) {
      problems.push({ file: relative, specifier, reason: 'host 侧不允许裸模块导入（没有 dependencies）' })
    }
  }
}

if (JSON_OUT) {
  console.log(JSON.stringify({ files: files.length, specifiers: checked, problems }, null, 2))
} else {
  console.log(`检查了 ${files.length} 个文件里的 ${checked} 条导入`)
  for (const problem of problems) console.log(`✖ ${problem.file} → ${problem.specifier}：${problem.reason}`)
  console.log('')
  console.log(problems.length === 0 ? 'PASS · 导入全部可解析，且没有非 node: 的裸模块依赖' : `FAIL · ${problems.length} 条导入有问题`)
}

process.exit(problems.length === 0 ? 0 : 1)
