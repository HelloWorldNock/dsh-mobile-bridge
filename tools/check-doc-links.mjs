#!/usr/bin/env node
/**
 * 文档相对链接检查（0.9.24 · G19）。
 *
 * 文档之间引用很多（README → docs/API.md、release note → docs/releases/…），
 * 重构时最容易留下"点了 404"的死链。这里只查**仓库内的相对链接**：
 *
 *   - `[文字](docs/API.md)`、`[文字](../host/README.md)`、`![图](evidence/x.png)`
 *   - 忽略 http/https/mailto 与纯锚点 `#section`
 *   - 目标文件必须存在；带 `#锚点` 的 `.md` 再核对标题 slug 是否存在
 *
 *   node tools/check-doc-links.mjs          # 只读
 *   node tools/check-doc-links.mjs --json
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const JSON_OUT = process.argv.includes('--json')

function walkMarkdown(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.toolchain') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walkMarkdown(full, out)
    else if (entry.name.endsWith('.md')) out.push(full)
  }
  return out
}

/** GitHub 风格的标题 slug：小写、去标点、空格转连字符。中文标题保留原字符。 */
function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^_{|}~]/g, '')
    .replace(/\s+/g, '-')
}

function headingsOf(file) {
  const text = readFileSync(file, 'utf8')
  const slugs = new Set()
  for (const line of text.split(/\r?\n/)) {
    const match = /^(#{1,6})\s+(.*)$/.exec(line)
    if (match !== null) slugs.add(slugify(match[2]))
  }
  return slugs
}

const files = [join(REPO, 'README.md'), join(REPO, 'contrib', 'README.md'), join(REPO, 'host', 'README.md'), ...walkMarkdown(join(REPO, 'docs'))].filter(
  (file) => existsSync(file)
)

const LINK = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
const problems = []
let checked = 0

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const relativeFile = file.slice(REPO.length + 1).split(sep).join('/')
  for (const match of text.matchAll(LINK)) {
    const raw = match[1]
    if (/^(https?:|mailto:|tel:|data:)/i.test(raw) || raw.startsWith('#')) continue
    checked += 1
    const [target, anchor = ''] = raw.split('#')
    const decoded = decodeURIComponent(target)
    const resolved = resolve(dirname(file), decoded)
    if (!existsSync(resolved)) {
      problems.push({ file: relativeFile, link: raw, reason: '目标文件不存在' })
      continue
    }
    if (anchor !== '' && extname(resolved) === '.md' && statSync(resolved).isFile()) {
      const slugs = headingsOf(resolved)
      if (!slugs.has(decodeURIComponent(anchor).toLowerCase())) {
        problems.push({ file: relativeFile, link: raw, reason: '锚点对不上任何标题' })
      }
    }
  }
}

if (JSON_OUT) {
  console.log(JSON.stringify({ files: files.length, links: checked, problems }, null, 2))
} else {
  console.log(`检查了 ${files.length} 篇文档里的 ${checked} 条站内链接`)
  for (const problem of problems) console.log(`✖ ${problem.file} → ${problem.link}：${problem.reason}`)
  console.log('')
  console.log(problems.length === 0 ? 'PASS · 站内链接全部可达' : `FAIL · ${problems.length} 条链接有问题`)
}

process.exit(problems.length === 0 ? 0 : 1)
