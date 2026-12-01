import os from 'node:os'
import { loadState, saveState, defaultStatePath, TIMEOUT_DEFAULTS, migrateGroupAuth } from './state.js'
import { createAuth } from './auth.js'
import { createBroadcaster, createSessionHub } from './events.js'
import { createApprovals } from './approvals.js'
import { createBridgeServer } from './server.js'
import { createDiscovery } from './discovery.js'
import { createTailscale } from './tailscale.js'
import { createGroup } from './group.js'
import { createCollab } from './collab.js'
import { createUpdater } from './update.js'
import { createCollabTool, registerCollabTool } from './tool.js'
import { createLogSink, wrapLogger, startLogTee } from './logs.js'
import { checkHostCompatibility, logCompatibility } from './compatibility-check.js'

export const name = 'mobile-bridge'
export const inject = ['sessionController', 'workspaceRegistry']

const VERSION = '0.9.23'
// 超时默认值不在这里重复定义——见 state.js 的 TIMEOUT_DEFAULTS（120/120/180 s），
// 配置里传了非法值时回落到同一组数，避免「面板显示 120 s、实际按 30 s 跑」这类偏差。
const DEFAULTS = {
  port: 48123,
  discoveryPort: 48124,
  bindHost: '0.0.0.0',
  discovery: true,
  phoneFirst: true,
  ...TIMEOUT_DEFAULTS
}

function positivePort(value, fallback) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 65_535 ? value : fallback
}

function timeout(value, fallback) {
  return Number.isFinite(value) && value >= 1_000 && value <= 600_000 ? Math.round(value) : fallback
}

export function apply(ctx, config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  // 日志先建起来：后面每个模块的 logger 都换成它，落盘从最早一行开始。
  const logs = createLogSink()
  const logger = wrapLogger(ctx.logger ?? console, logs)
  const stopTee = startLogTee(logs)

  // 宿主升级最容易坏在「方法还在但签名变了」这类静默问题上：
  // 启动时点一遍接口，结果同时进运行日志和面板（/api/setup/state 的 compatibility）。
  const compatibility = checkHostCompatibility(ctx, { version: VERSION })
  logCompatibility(compatibility, logger)
  const cfg = {
    port: positivePort(raw.port, DEFAULTS.port),
    discoveryPort: positivePort(raw.discoveryPort, DEFAULTS.discoveryPort),
    bindHost: typeof raw.bindHost === 'string' && raw.bindHost !== '' ? raw.bindHost : DEFAULTS.bindHost,
    maxEventBytes: Number.isFinite(raw.maxEventBytes) ? raw.maxEventBytes : 32_768
  }

  let stopped = false
  let server = null
  let discovery = null
  let tailscale = null
  let hub = null
  let approvals = null
  let broadcast = null
  let group = null
  let collab = null
  let updater = null
  let actualPort = cfg.port

  async function start() {
    const state = await loadState()
    const statePath = defaultStatePath()
    // SEC-01：0.9.21 的明文组密钥换成摘要。改了必须立刻落盘，否则下次启动会换一把新凭据，
    // 对端看到的就是一个不认识的成员。
    if (migrateGroupAuth(state)) {
      try {
        await saveState(state, statePath)
        logger.info?.('[mobile-bridge] group credentials migrated to hashed storage')
      } catch (error) {
        logger.error?.(`[mobile-bridge] 组凭据迁移落盘失败：${String(error?.message ?? error)}`)
      }
    }
    if (typeof raw.hostName === 'string' && raw.hostName.trim() !== '') state.hostName = raw.hostName.trim()
    if (typeof raw.phoneFirst === 'boolean') state.settings.phoneFirst = raw.phoneFirst
    if (typeof raw.discovery === 'boolean') state.settings.discovery = raw.discovery
    if (Number.isFinite(raw.approvalTimeoutMs)) state.settings.approvalTimeoutMs = timeout(raw.approvalTimeoutMs, DEFAULTS.approvalTimeoutMs)
    if (Number.isFinite(raw.questionTimeoutMs)) state.settings.questionTimeoutMs = timeout(raw.questionTimeoutMs, DEFAULTS.questionTimeoutMs)
    if (Number.isFinite(raw.planReviewTimeoutMs)) state.settings.planReviewTimeoutMs = timeout(raw.planReviewTimeoutMs, DEFAULTS.planReviewTimeoutMs)
    if (typeof raw.workspaceRoot === 'string') state.settings.workspaceRoot = raw.workspaceRoot.trim()

    const auth = createAuth({
      state,
      save: () => saveState(state, statePath),
      settings: state.settings,
      logger
    })

    // 绑定组：同一部手机绑定过的 PC 端互相登记，形成可协作的小组。
    group = createGroup({
      state,
      save: () => saveState(state, statePath),
      logger,
      port: () => actualPort
    })
    collab = createCollab({ group, logger })

    // 版本检查：只查 GitHub 上最新 release，不自动下载、不自动安装。
    updater = createUpdater({ version: VERSION, logger })

    // 嵌入式 userspace tailnet 节点：手机在没有系统 Tailscale 的 PC 上也能连。
    tailscale = createTailscale({
      settings: state.settings,
      save: () => saveState(state, statePath),
      logger,
      deviceId: state.deviceId
    })
    tailscale.onStatusChange(() => syncDiscovery())

    broadcast = createBroadcaster({ logger })
    hub = createSessionHub({
      ctx,
      controller: ctx.sessionController,
      broadcast,
      logger,
      onTurnEnd: (payload) => {
        broadcast.broadcast('notice', {
          kind: 'turn-end',
          sessionId: payload.sessionId,
          title: payload.title,
          text: payload.text,
          durationMs: payload.durationMs,
          reason: payload.reason
        })
      },
      onTurnError: (payload) => {
        broadcast.broadcast('notice', {
          kind: 'turn-error',
          sessionId: payload.sessionId,
          title: payload.title,
          text: payload.message
        })
      }
    })

    approvals = createApprovals({
      ctx,
      broadcast,
      settings: state.settings,
      logger,
      titleFor: (sessionId) => hub.summaries.get(sessionId)?.title ?? null,
      onAttention: (payload) => {
        broadcast.broadcast('notice', { kind: 'attention', ...payload })
      }
    })

    function syncDiscovery() {
      if (stopped) return
      if (state.settings.discovery === true && discovery === null) {
        discovery = createDiscovery({
          port: cfg.discoveryPort,
          bridgePort: actualPort,
          deviceId: state.deviceId,
          hostName: state.hostName,
          version: VERSION,
          logger,
          extraEndpoints: () => tailscale?.endpoints() ?? []
        })
      } else if (state.settings.discovery !== true && discovery !== null) {
        discovery.close()
        discovery = null
      }
    }

    server = createBridgeServer({
      config: { ...cfg, port: actualPort },
      state,
      auth,
      broadcast,
      hub,
      approvals,
      settings: state.settings,
      logger,
      version: VERSION,
      ctx,
      logs,
      compatibility,
      onDiscoveryChange: syncDiscovery,
      tailscale,
      group,
      updater
    })

    actualPort = await server.listen()
    await tailscale.configure(actualPort)
    await tailscale.start()
    group.start()
    updater.start()
    registerCollabTool({ ctx, tool: createCollabTool({ collab }), logger })
    syncDiscovery()
    logger.info?.(`[mobile-bridge] listening on http://${cfg.bindHost}:${actualPort} (discovery udp/${cfg.discoveryPort})`)
    logger.info?.(`[mobile-bridge] v${VERSION} · ${process.platform}/${process.arch} · node ${process.version} · 日志 ${logs.path ?? '(未落盘)'}`)
    // 网页控制端已经移除：根路径只回 404 提示。配对入口在 DSH 侧栏的「手机远控」面板。
    logger.info?.(`[mobile-bridge] 配对入口：在 DSH 侧栏点「手机远控」打开面板，用面板上的 6 位配对码配对新手机`)
  }

  const ready = start().catch((error) => {
    logger.error?.(`[mobile-bridge] failed to start: ${error?.stack ?? String(error)}`)
  })

  ctx.effect(() => {
    return () => {
      stopped = true
      stopTee()
      void (async () => {
        await ready
        try {
          discovery?.close()
          discovery = null
          group?.dispose()
          updater?.dispose()
          await tailscale?.dispose()
          await server?.close()
          approvals?.dispose()
          hub?.dispose()
          broadcast?.dispose()
        } catch (error) {
          logger.warn?.(`[mobile-bridge] shutdown failed: ${String(error)}`)
        }
      })()
    }
  })
}
