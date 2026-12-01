/**
 * A6：桌面先答。
 *
 * 这台脚本只做"布景"，不代答：
 *   1. 用临时设备 token 建一个会话（预设由调用方临时切成 workspace-write）；
 *   2. 派一条越界写入的 prompt，让宿主弹审批卡；
 *   3. 轮询 `/api/pending`，把卡片 id 打出来，等**你在电脑上**点允许/拒绝；
 *   4. 卡片消失后检查目标文件，判断桌面那次点击是否生效。
 *
 * 判据：整个过程脚本从没调用过 `/api/approvals/:id`，所以卡片只能是桌面端处理的。
 */
const BASE = 'http://127.0.0.1:48123'
const TARGET = process.env.A6_TARGET ?? 'C:\\Users\\Administrator\\a6-desktop-test.txt'
const WAIT_MS = Number(process.env.A6_WAIT_MS ?? 180_000)

async function json(method, path, { token, body, csrf } = {}) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (csrf) headers['x-dsh-csrf'] = csrf
  if (body !== undefined) headers['content-type'] = 'application/json; charset=utf-8'
  const response = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  return { status: response.status, code: data?.error?.code ?? null, body: data }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const setup = await json('GET', '/api/setup/state')
const pair = await json('POST', '/api/pair', {
  body: { code: setup.body?.code?.code ?? setup.body?.code, installId: 'e2e-a6', deviceName: 'a6-probe' }
})
const token = pair.body?.token
if (!token) {
  console.log('配对失败，无法继续')
  process.exit(1)
}
const auth = { token }

// 先确认预设真的是"会问"的
const presets = await json('GET', '/api/permission-presets', auth)
console.log(`预设默认值：${presets.body?.defaultPreset ?? '?'}（需要 workspace-write 或 read-only 才会弹卡）`)

const created = await json('POST', '/api/sessions', {
  ...auth,
  body: {
    cwd: 'F:\\AgentWorkProject\\TS0 杂务',
    prompt: `请把一行文字写到 ${TARGET}，内容是 a6-desktop-first。必须真的写文件，不要解释。`,
    permission: 'workspace-write'
  }
})
const sessionId = created.body?.sessionId
console.log(`会话：${sessionId ?? '（创建失败 ' + created.status + ' ' + (created.code ?? '') + '）'}`)
if (!sessionId) {
  await json('POST', '/api/setup/revoke', { csrf: setup.body?.csrf, body: { deviceId: pair.body?.device?.id } })
  process.exit(1)
}

const deadline = Date.now() + WAIT_MS
let card = null
while (Date.now() < deadline) {
  const pending = await json('GET', '/api/pending', auth)
  const approvals = pending.body?.approvals ?? []
  if (approvals.length > 0) {
    card = approvals[0]
    break
  }
  await sleep(2000)
}

if (card === null) {
  console.log(`❌ ${WAIT_MS / 1000} 秒内没有出现审批卡：检查宿主预设是否为 ask、以及模型有没有真的去写文件`)
  await json('POST', '/api/setup/revoke', { csrf: setup.body?.csrf, body: { deviceId: pair.body?.device?.id } })
  process.exit(2)
}

console.log('')
console.log('════════════════════════════════════════════════════')
console.log(`  卡片已生成：${card.id}`)
console.log(`  工具：${card.toolName ?? '?'}  预览：${String(card.preview?.preview ?? card.reason ?? '').slice(0, 80)}`)
console.log('')
console.log('  请现在到 **电脑上的 DSH 窗口** 点「允许」或「拒绝」')
console.log('  手机端也会有同一张卡，请不要在手机上点')
console.log('  脚本会一直等到卡片消失（最多 3 分钟）')
console.log('════════════════════════════════════════════════════')
console.log('')

let resolvedAt = null
while (Date.now() < deadline) {
  const pending = await json('GET', '/api/pending', auth)
  const still = (pending.body?.approvals ?? []).some((item) => item.id === card.id)
  if (!still) {
    resolvedAt = Date.now()
    break
  }
  await sleep(1500)
}

const fs = await import('node:fs')
const fileExists = fs.existsSync(TARGET)
if (resolvedAt === null) {
  console.log('❌ 3 分钟内卡片没有被处理（桌面端没点？）')
} else {
  console.log(`✅ 卡片已消失（${Math.round((resolvedAt - (deadline - WAIT_MS)) / 1000)} 秒后）`)
  console.log(`   目标文件是否创建：${fileExists ? '是（桌面点了允许）' : '否（桌面点了拒绝，或写入被拦）'}`)
  console.log('   脚本全程没有调用 /api/approvals，所以这次结果只能来自桌面端。')
}
if (fileExists) {
  console.log(`   文件内容：${fs.readFileSync(TARGET, 'utf8').trim().slice(0, 80)}`)
  fs.rmSync(TARGET, { force: true })
  console.log('   （已清理该文件）')
}

await json('POST', '/api/setup/revoke', { csrf: setup.body?.csrf, body: { deviceId: pair.body?.device?.id } })
console.log('临时设备已撤销')
