/**
 * dsh-mobile-bridge — DSH client panel.
 *
 * The PC-side control surface lives inside DSH instead of a standalone web
 * page. It talks to the local bridge HTTP API (loopback only) and is exposed
 * in two slots: the sidebar footer button and Settings → Plugins.
 */
window.__ModuleLoader__.load({
  id: "dsh-mobile-bridge",
  factory: (require) => {
    const React = require("react")
    const { useCallback, useEffect, useRef, useState } = React
    const h = React.createElement
    let ReactDOM = null
    try {
      ReactDOM = require("react-dom")
    } catch (_) {
      ReactDOM = null
    }

    // 桥接端口可配（cordis.patch.yml 的 port），但面板跑在 DSH 渲染进程里，拿不到宿主配置。
    // 折中：默认 48123，成功连过一次的地址记在 localStorage，面板启动时先试它；
    // 改过端口的话，在「桥接设置 → 桥接地址」里填一次，之后一直生效。
    const DEFAULT_PORT = 48123
    const BASE_KEY = "dmb.bridgeBase"

    function readBridgeBase() {
      try {
        return window.localStorage.getItem(BASE_KEY) || ""
      } catch (_) {
        return ""
      }
    }

    function rememberBridgeBase(value) {
      try {
        if (value) window.localStorage.setItem(BASE_KEY, value)
        else window.localStorage.removeItem(BASE_KEY)
      } catch (_) {
        /* 隐私模式等场景写不进去：只影响下次启动的默认值 */
      }
    }

    /** 当前 BASE 的端口号：面板显示用（改过 port 之后不该再写死 48123）。 */
    function bridgePort() {
      try {
        const url = new URL(BASE)
        if (url.port !== "") return url.port
        return url.protocol === "https:" ? "443" : "80"
      } catch (_) {
        return String(DEFAULT_PORT)
      }
    }

    function normalizeBridgeBase(value) {
      const text = String(value || "").trim().replace(/\/+$/, "")
      if (text === "") return ""
      return /^https?:\/\//i.test(text) ? text : `http://${text}`
    }

    const DEFAULT_BASE = `http://127.0.0.1:${DEFAULT_PORT}`
    let BASE = normalizeBridgeBase(readBridgeBase()) || DEFAULT_BASE
    const STYLE_ID = "dsh-mobile-bridge-client-css"
    function ensureStyle() {
      if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return
      const style = document.createElement("style")
      style.id = STYLE_ID
      style.textContent = `
    .dmb-side{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;color:inherit;font:inherit;padding:8px 10px;border-radius:10px;cursor:pointer;text-align:left}
    .dmb-side:hover{background:rgba(77,107,254,.09);color:#4D6BFE}
    .dmb-backdrop{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(15,23,42,.36);backdrop-filter:blur(2px)}
    .dmb-panel{width:min(720px,94vw);max-height:88vh;overflow:auto;border-radius:18px;background:#fff;color:#0F172A;border:1px solid rgba(15,23,42,.08);box-shadow:0 28px 70px rgba(15,23,42,.24);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}
    body[data-ds-dark-theme] .dmb-panel{background:#151A23;color:#E8EDF6;border-color:rgba(255,255,255,.1);box-shadow:0 28px 70px rgba(0,0,0,.5)}
    .dmb-embedded{border:1px solid rgba(127,127,127,.22);border-radius:16px;padding:18px;background:transparent}
    .dmb-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:22px 24px 0}
    .dmb-title{font-size:19px;font-weight:650;letter-spacing:.01em}
    .dmb-sub{margin-top:4px;font-size:12px;color:#667085}
    body[data-ds-dark-theme] .dmb-sub{color:#98A4B8}
    .dmb-close{border:0;background:transparent;color:inherit;font-size:22px;line-height:1;cursor:pointer;padding:2px 6px;border-radius:8px;opacity:.65}
    .dmb-close:hover{opacity:1;background:rgba(127,127,127,.14)}
    .dmb-body{padding:18px 24px 24px;display:flex;flex-direction:column;gap:16px}
    .dmb-status{display:inline-flex;align-items:center;gap:7px;font-size:12px;padding:4px 9px;border-radius:999px;background:rgba(22,163,74,.1);color:#16A34A;white-space:nowrap}
    .dmb-status.bad{background:rgba(220,38,38,.1);color:#DC2626}
    .dmb-dot{width:7px;height:7px;border-radius:50%;background:currentColor}
    .dmb-card{border:1px solid rgba(127,127,127,.2);border-radius:14px;padding:16px 18px}
    .dmb-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
    .dmb-label{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#667085;margin-bottom:5px}
    body[data-ds-dark-theme] .dmb-label{color:#8B97AB}
    .dmb-value{font-weight:600;font-size:14px;word-break:break-all}
    .dmb-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
    .dmb-ips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
    .dmb-chip{font-size:12px;padding:4px 9px;border-radius:8px;background:rgba(77,107,254,.09);color:#4D6BFE;border:0;cursor:pointer;font-family:inherit}
    .dmb-pair{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}
    .dmb-code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:.12em;color:#4D6BFE;line-height:1.1}
    .dmb-count{font-size:12px;color:#667085;margin-top:6px}
    body[data-ds-dark-theme] .dmb-count{color:#98A4B8}
    .dmb-bar{height:4px;border-radius:2px;background:rgba(77,107,254,.16);overflow:hidden;margin-top:8px;width:220px;max-width:100%}
    .dmb-bar i{display:block;height:100%;background:#4D6BFE;transition:width .3s linear}
    .dmb-actions{display:flex;gap:8px;flex-wrap:wrap}
    .dmb-btn{border:1px solid rgba(127,127,127,.28);background:transparent;color:inherit;font:inherit;font-size:13px;padding:7px 12px;border-radius:9px;cursor:pointer}
    .dmb-btn:hover{background:rgba(127,127,127,.09)}
    .dmb-btn.primary{border-color:#4D6BFE;background:#4D6BFE;color:#fff}
    .dmb-btn.primary:hover{background:#3B55D9}
    .dmb-btn.danger{color:#DC2626;border-color:rgba(220,38,38,.35)}
    .dmb-btn:disabled{opacity:.5;cursor:default}
    .dmb-devices{display:flex;flex-direction:column;gap:8px}
    .dmb-device{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:10px;background:rgba(127,127,127,.07)}
    .dmb-device .grow{flex:1;min-width:0}
    .dmb-device .name{font-weight:600;font-size:13px}
    .dmb-device .meta{font-size:11px;color:#667085;margin-top:2px}
    body[data-ds-dark-theme] .dmb-device .meta{color:#98A4B8}
    .dmb-empty{font-size:12px;color:#667085;padding:6px 0}
    .dmb-setting{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid rgba(127,127,127,.14)}
    .dmb-setting:last-child{border-bottom:0}
    .dmb-setting .grow{flex:1;min-width:0}
    .dmb-setting .name{font-weight:600;font-size:13px}
    .dmb-setting .hint{font-size:11px;color:#667085;margin-top:2px}
    body[data-ds-dark-theme] .dmb-setting .hint{color:#98A4B8}
    .dmb-num{width:88px;padding:6px 8px;border-radius:8px;border:1px solid rgba(127,127,127,.3);background:transparent;color:inherit;font:inherit;text-align:right}
    .dmb-switch{appearance:none;-webkit-appearance:none;width:40px;height:24px;border-radius:999px;background:#CBD5E1;position:relative;cursor:pointer;transition:background .16s ease;flex:none}
    .dmb-switch::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(15,23,42,.25);transition:transform .16s ease}
    .dmb-switch:checked{background:#4D6BFE}
    .dmb-switch:checked::after{transform:translateX(16px)}
    .dmb-switch:focus-visible{outline:2px solid #4D6BFE;outline-offset:2px}
    .dmb-alert{border-radius:10px;padding:10px 12px;font-size:12px;background:rgba(220,38,38,.08);color:#DC2626}
    .dmb-notice{border-radius:10px;padding:10px 12px;font-size:12px;background:rgba(180,83,9,.10);color:#8A5A00}
    body[data-ds-dark-theme] .dmb-notice{background:rgba(245,158,11,.16);color:#F3C77B}
    .dmb-input{width:100%;padding:7px 9px;border-radius:8px;border:1px solid rgba(127,127,127,.3);background:transparent;color:inherit;font:inherit;font-size:13px}
    .dmb-input:focus-visible{outline:2px solid #4D6BFE;outline-offset:1px}
    .dmb-select{width:100%;padding:7px 9px;border-radius:8px;border:1px solid rgba(127,127,127,.3);background:transparent;color:inherit;font:inherit;font-size:13px}
    .dmb-join{display:flex;flex-direction:column;gap:6px;margin-top:8px;max-width:440px}
    .dmb-peer-url{font-size:11px;color:#667085;word-break:break-all}
    body[data-ds-dark-theme] .dmb-peer-url{color:#98A4B8}
    .dmb-tag{font-size:11px;padding:3px 8px;border-radius:999px;background:rgba(127,127,127,.14);color:#667085;flex:none}
    .dmb-tag.ok{background:rgba(22,163,74,.14);color:#16A34A}
    .dmb-tag.warn{background:rgba(217,119,6,.16);color:#B45309}
    .dmb-tag.bad{background:rgba(220,38,38,.12);color:#DC2626}
    .dmb-log{margin-top:10px;max-height:130px;overflow:auto;padding:9px 11px;border-radius:10px;background:rgba(127,127,127,.08);font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-all}
    .dmb-row{display:flex;align-items:center;gap:8px}
    .dmb-row .grow{flex:1;min-width:0}
    .dmb-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-size:11px;color:#667085}
    body[data-ds-dark-theme] .dmb-foot{color:#8B97AB}
    .dmb-saved{font-size:12px;color:#16A34A}
    @media(max-width:720px){.dmb-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    `
      document.head.appendChild(style)
    }


    /** 候选地址：当前生效的 → 上次记住的 → 默认。用于启动时"记住的地址已失效"的自愈。 */
    function candidateBases() {
      const list = [BASE, normalizeBridgeBase(readBridgeBase()), DEFAULT_BASE].filter(Boolean)
      return list.filter((value, index) => list.indexOf(value) === index)
    }

    async function api(path, init) {
      let lastError = null
      for (const base of candidateBases()) {
        try {
          const response = await fetch(base + path, {
            cache: "no-store",
            ...(init || {}),
          })
          const text = await response.text()
          let data = null
          try {
            data = text ? JSON.parse(text) : null
          } catch (_) {
            data = null
          }
          if (!response.ok) {
            const message = data && data.error && data.error.message ? data.error.message : `HTTP ${response.status}`
            const error = new Error(message)
            error.status = response.status
            throw error
          }
          if (base !== BASE) {
            BASE = base
            rememberBridgeBase(base)
          }
          return data
        } catch (error) {
          lastError = error
        }
      }
      throw lastError || new Error("桥接未响应")
    }

    function fmtTime(iso) {
      if (!iso) return "从未"
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return "—"
      return date.toLocaleString("zh-CN", { hour12: false })
    }

    // 面板上用户常常直接粘「192.168.1.10:48123」，没有 http://。
    // 这里先本地判一遍，能自动补全的就补全，补不了的当场给可读的提示，
    // 不要等到提交后由服务端回一句 400（那条提示原来还会被轮询抹掉）。
    function parseGroupUrl(text) {
      const raw = String(text || "").trim().replace(/\/+$/, "")
      if (raw === "") return { url: "", error: "先填对方 PC 的地址" }
      const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`
      let parsed = null
      try {
        parsed = new URL(withScheme)
      } catch (_) {
        parsed = null
      }
      if (parsed === null || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
        return { url: "", error: "地址看不懂，填对方 PC 的地址，例如 192.168.1.10:48123" }
      }
      if (parsed.port === "") {
        return { url: "", error: "地址要带端口，通常是 48123，例如 192.168.1.10:48123" }
      }
      if (parsed.username !== "" || parsed.password !== "") {
        return { url: "", error: "地址不要带用户名密码" }
      }
      return { url: `${parsed.protocol}//${parsed.host}`, error: "" }
    }

    /** 6 位配对码中间插两个空格，方便照着念。 */
    function formatCode(code) {
      const raw = String(code || "").replace(/\D/g, "")
      if (raw.length !== 6) return code || "------"
      return raw.slice(0, 3) + "  " + raw.slice(3)
    }

    function PhoneIcon() {
      return h(
        "svg",
        { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", "aria-hidden": "true" },
        h("rect", { x: 6, y: 2.5, width: 12, height: 19, rx: 2.6, stroke: "currentColor", strokeWidth: 1.7 }),
        h("path", { d: "M10.5 18.5h3", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" }),
      )
    }

    /** 桥接在线状态点 + 文案。 */
    function Status({ ok, text }) {
      return h(
        "span",
        { className: "dmb-status" + (ok ? "" : " bad") },
        h("span", { className: "dmb-dot" }),
        text,
      )
    }

    /** 面板整体崩溃时的兜底页：只显示错误与关闭按钮。 */
    function ErrorPanel({ error, onClose }) {
      return h(
        "div",
        { className: "dmb-panel", style: { padding: 22 } },
        h("div", { className: "dmb-title" }, "手机远控面板加载出错"),
        h("div", { className: "dmb-alert", style: { marginTop: 12 } }, String(error?.message || error)),
        h("button", { className: "dmb-btn", style: { marginTop: 14 }, onClick: onClose }, "关闭"),
      )
    }

    /**
     * 已配对设备卡片。
     *
     * 从 `PanelBody` 里搬出来：只吃 `devices` / `busy` 与一个撤销回调，不碰任何外部状态，
     * 因此可以用假 React 直接渲染（见 `test/client-render.test.js`）。
     */
    function DevicesCard({ devices, busy, onRevoke }) {
      const active = (devices || []).filter((device) => !device.revokedAt)
      return h(
        "div",
        { className: "dmb-card" },
        h("div", { className: "dmb-label", style: { marginBottom: 10 } }, "已配对设备"),
        h(
          "div",
          { className: "dmb-devices" },
          active.length === 0
            ? h("div", { className: "dmb-empty" }, "还没有设备配对")
            : active.map((device) =>
                h(
                  "div",
                  { className: "dmb-device", key: device.id },
                  h("span", { className: "dmb-dot", style: { color: "#16A34A" } }),
                  h(
                    "div",
                    { className: "grow" },
                    h("div", { className: "name" }, device.name || "Android 设备"),
                    h("div", { className: "meta" }, `${device.model || "未知型号"} · 最近 ${fmtTime(device.lastSeenAt)}`),
                  ),
                  h(
                    "button",
                    { className: "dmb-btn", disabled: busy !== "", onClick: () => onRevoke(device) },
                    "撤销",
                  ),
                ),
              ),
        ),
      )
    }

    /**
     * 运行日志卡片。
     *
     * 只负责展示与派发回调：展开/收起、读取中、复制、刷新、导出链接都在这里，
     * 真正的取数仍在 `PanelBody`（`loadLogs` 走 loopback 的 `/api/setup/logs`）。
     */
    function LogCard({ logsPath, open, busy, text, onToggle, onCopy, onRefresh, baseUrl }) {
      return h(
        "div",
        { className: "dmb-card" },
        h("div", { className: "dmb-label", style: { marginBottom: 6 } }, "运行日志"),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, "bridge.log"),
            h(
              "div",
              { className: "hint" },
              logsPath
                ? `手机连不上、审批不同步之类的怪问题，导出这个文件发出去就行：${logsPath}`
                : "这次运行没有落盘（只保留在内存里），重启后清空。",
            ),
          ),
          h("button", { className: "dmb-btn", onClick: onToggle }, open ? "收起日志" : "查看最近日志"),
          h(
            "a",
            { className: "dmb-btn primary", href: `${baseUrl}/api/setup/logs?lines=800`, download: "dsh-remote-host.log" },
            "导出日志文件",
          ),
        ),
        open ? h("div", { className: "dmb-log" }, busy && !text ? "读取中…" : text || "（还没有日志）") : null,
        open
          ? h(
              "div",
              { className: "dmb-actions", style: { marginTop: 10 } },
              h("button", { className: "dmb-btn", onClick: onCopy }, "复制全部"),
              h("button", { className: "dmb-btn", onClick: onRefresh, disabled: busy }, busy ? "读取中…" : "刷新"),
            )
          : null,
      )
    }

    /**
     * 版本与更新卡片（R22 第七刀）。
     *
     * 从 `PanelBody` 搬出：只吃 `version` / `update` / `busy` / `error` 与一个「检查更新」回调。
     * 文案分支（没查过 / 查询失败 / 有新版本 / 已最新）都在组件内，方便逐条断言。
     */
    function UpdateCard({ version, update, busy, error, onCheck }) {
      return h(
        "div",
        { className: "dmb-card" },
        h("div", { className: "dmb-label", style: { marginBottom: 6 } }, "版本"),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, `dsh-mobile-bridge ${version || ""}`),
            h(
              "div",
              { className: "hint" },
              update === null
                ? "还没查过 GitHub 上的最新版本。"
                : update.error
                  ? update.error
                  : update.hasUpdate
                    ? `发现新版本 ${update.latest}（当前 ${update.current}），${fmtTime(update.checkedAt)} 查到。`
                    : `已是最新版本，${fmtTime(update.checkedAt)} 查过。`,
            ),
          ),
          h("button", { className: "dmb-btn", disabled: busy !== "", onClick: onCheck }, busy === "update" ? "检查中…" : "检查更新"),
        ),
        error !== "" ? h("div", { className: "dmb-alert", style: { marginTop: 10 } }, error) : null,
        update !== null && update.hasUpdate
          ? h(
              "div",
              { className: "dmb-setting" },
              h(
                "div",
                { className: "grow" },
                h("div", { className: "name" }, `新版本 ${update.latest}`),
                h("div", { className: "hint" }, update.notes ? update.notes : "去发布页看这次改了什么。"),
              ),
              h("a", { className: "dmb-btn primary", href: update.url, target: "_blank", rel: "noreferrer" }, "打开发布页"),
            )
          : null,
        update !== null && !update.hasUpdate && update.url
          ? h(
              "div",
              { className: "dmb-sub", style: { marginTop: 8 } },
              "更新包：",
              h("a", { href: update.url, target: "_blank", rel: "noreferrer", style: { color: "#4D6BFE" } }, update.url),
            )
          : null,
      )
    }

    /**
     * 桥接设置卡片（R22 第八刀）：手机优先审批、局域网发现、三个等待时长、协作工作区、
     * 默认工作区目录，以及保存按钮。
     *
     * 只吃 `form` 与回调：改字段走 `onPatch(patch)`，保存走 `onSave()`，
     * 真正的 POST 与状态仍在 `PanelBody`。
     */
    function BridgeSettingsCard({ workspaces, form, error, busy, saved, onPatch, onSave, bridgeBase, onBaseChange }) {
      return h(
        "div",
        { className: "dmb-card" },
        h("div", { className: "dmb-label", style: { marginBottom: 6 } }, "桥接设置"),
        error !== "" ? h("div", { className: "dmb-alert", style: { marginBottom: 10 } }, error) : null,
        h(
          "div",
          { className: "dmb-setting" },
          h("div", { className: "grow" }, h("div", { className: "name" }, "手机优先审批"), h("div", { className: "hint" }, "手机在线时由手机处理审批与提问；超时或离线自动交回桌面。")),
          h("input", { className: "dmb-switch", type: "checkbox", checked: form.phoneFirst, onChange: (event) => onPatch({ phoneFirst: event.target.checked }) }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h("div", { className: "grow" }, h("div", { className: "name" }, "局域网发现"), h("div", { className: "hint" }, "允许手机通过 UDP 广播自动找到这台电脑。")),
          h("input", { className: "dmb-switch", type: "checkbox", checked: form.discovery, onChange: (event) => onPatch({ discovery: event.target.checked }) }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h("div", { className: "grow" }, h("div", { className: "name" }, "审批等待"), h("div", { className: "hint" }, "秒；超时后交回桌面处理。")),
          h("input", { className: "dmb-num", type: "number", min: 5, max: 600, value: Math.round(form.approvalTimeoutMs / 1000), onChange: (event) => onPatch({ approvalTimeoutMs: Number(event.target.value) * 1000 }) }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h("div", { className: "grow" }, h("div", { className: "name" }, "提问等待"), h("div", { className: "hint" }, "秒；普通用户问题的等待时间。")),
          h("input", { className: "dmb-num", type: "number", min: 5, max: 600, value: Math.round(form.questionTimeoutMs / 1000), onChange: (event) => onPatch({ questionTimeoutMs: Number(event.target.value) * 1000 }) }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h("div", { className: "grow" }, h("div", { className: "name" }, "计划审阅等待"), h("div", { className: "hint" }, "秒；计划卡片的等待时间。")),
          h("input", { className: "dmb-num", type: "number", min: 5, max: 600, value: Math.round(form.planReviewTimeoutMs / 1000), onChange: (event) => onPatch({ planReviewTimeoutMs: Number(event.target.value) * 1000 }) }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, "协作工作区"),
            h("div", { className: "hint" }, "对端派过来的协作任务都在这个工作区里建会话，产物只写这里；不选则用下面手填的绝对路径，都留空表示跟随会话自己的 cwd。"),
          ),
          h(
            "div",
            { className: "dmb-join", style: { width: 300, marginTop: 0 } },
            h(
              "select",
              {
                className: "dmb-select",
                value: form.collabWorkspaceId,
                onChange: (event) => {
                  const id = event.target.value
                  const picked = (workspaces || []).find((item) => item.id === id)
                  onPatch({ collabWorkspaceId: id, collabRoot: picked ? picked.path : form.collabRoot })
                },
              },
              h("option", { value: "" }, "不限定（使用下面的路径）"),
              (workspaces || []).map((item) => h("option", { key: item.id, value: item.id }, `${item.title || item.id} — ${item.path}`)),
            ),
            h("input", {
              className: "dmb-input",
              placeholder: "F:\\collab",
              value: form.collabRoot,
              onChange: (event) => onPatch({ collabWorkspaceId: "", collabRoot: event.target.value }),
            }),
          ),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, "默认工作区目录"),
            h("div", { className: "hint" }, "手机新建任务时可以在这个目录下直接建新的工作区文件夹；留空表示手机端不能建。必须是已存在的绝对路径。"),
          ),
          h("input", {
            className: "dmb-input",
            style: { width: 300 },
            placeholder: "F:\\AgentWorkProject",
            value: form.workspaceRoot,
            onChange: (event) => onPatch({ workspaceRoot: event.target.value }),
          }),
        ),
        // 面板连的是哪个端口：桥接端口可配（cordis.patch.yml 的 port），面板却只能靠约定 +
        // 本地记住上一次成功连接的地址。留空就回到默认 48123。
        bridgeBase === undefined
          ? null
          : h(
              "div",
              { className: "dmb-setting" },
              h(
                "div",
                { className: "grow" },
                h("div", { className: "name" }, "桥接地址"),
                h(
                  "div",
                  { className: "hint" },
                  "面板要连的桥接端口。改过 port 之后在这里填 http://127.0.0.1:新端口 并保存；留空回到默认 48123。会记在本机浏览器里。",
                ),
              ),
              h("input", {
                className: "dmb-input",
                style: { width: 300 },
                placeholder: "http://127.0.0.1:48123",
                value: bridgeBase,
                onChange: (event) => onBaseChange && onBaseChange(event.target.value),
              }),
            ),
        h(
          "div",
          { className: "dmb-actions", style: { marginTop: 12 } },
          h("button", { className: "dmb-btn primary", onClick: onSave, disabled: busy !== "" }, busy === "save" ? "保存中…" : "保存设置"),
          saved ? h("span", { className: "dmb-saved" }, saved) : null,
        ),
      )
    }

    /**
     * PC 绑定组卡片（R22 第九刀）。
     *
     * 只管画：组状态、邀请码、组内 PC 列表、加入表单，以及 5 个按钮。
     * 建组/退出/生成邀请码/移出/加入的副作用（post、confirm、地址与邀请码校验）都在
     * `PanelBody` 的回调里，组件不碰网络、不读全局。
     */
    function GroupCard({ group, busy, error, saved, url, code, onUrlChange, onCodeChange, onCreate, onLeave, onInvite, onForget, onJoin }) {
      const groupState = group || { group: null, peers: [], invite: null }
      const peers = Array.isArray(groupState.peers) ? groupState.peers : []
      const invite = groupState.invite || null
      const joined = Boolean(groupState.group)

      return h(
        "div",
        { className: "dmb-card" },
        h("div", { className: "dmb-label", style: { marginBottom: 8 } }, "PC 绑定组"),
        error !== "" ? h("div", { className: "dmb-alert", style: { marginBottom: 10 } }, error) : null,
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, joined ? groupState.group.name || "绑定组" : "还没有绑定组"),
            h(
              "div",
              { className: "hint" },
              joined
                ? `${groupState.group.id} · ${peers.length} 台协作 PC`
                : "把几台电脑绑到同一个组里，Agent 之间就能互相派活、交换产物文件。",
            ),
          ),
          joined
            ? h("button", { className: "dmb-btn danger", disabled: busy !== "", onClick: onLeave }, busy === "group-leave" ? "退出中…" : "退出")
            : h("button", { className: "dmb-btn primary", disabled: busy !== "", onClick: onCreate }, busy === "group-create" ? "创建中…" : "创建组"),
        ),
        joined
          ? h(
              "div",
              { className: "dmb-setting" },
              h(
                "div",
                { className: "grow" },
                h("div", { className: "name" }, invite ? `邀请码 ${formatCode(invite.code)}` : "邀请码"),
                h(
                  "div",
                  { className: "hint" },
                  invite
                    ? "在另一台 PC 的面板里选「加入绑定组」，填这台 PC 的地址和这个 6 位码。"
                    : "生成一个一次性邀请码，让另一台 PC 加入这个组。",
                ),
              ),
              h("button", { className: "dmb-btn", disabled: busy !== "", onClick: onInvite }, busy === "group-invite" ? "生成中…" : invite ? "换一个" : "生成邀请码"),
            )
          : null,
        joined
          ? h(
              "div",
              null,
              h("div", { className: "dmb-label", style: { marginTop: 14, marginBottom: 8 } }, "组内 PC"),
              h(
                "div",
                { className: "dmb-devices" },
                peers.length === 0
                  ? h("div", { className: "dmb-empty" }, "还没有其他 PC 加入")
                  : peers.map((peer) =>
                      h(
                        "div",
                        { className: "dmb-device", key: peer.deviceId },
                        h("span", { className: "dmb-dot", style: { color: peer.status === "online" ? "#16A34A" : "#94A3B8" } }),
                        h(
                          "div",
                          { className: "grow" },
                          h("div", { className: "name" }, peer.name || peer.deviceId),
                          h("div", { className: "dmb-peer-url" }, `${peer.status === "online" ? "在线" : "离线"} · ${peer.baseUrl}`),
                        ),
                        h("button", { className: "dmb-btn", disabled: busy !== "", onClick: () => onForget(peer) }, "移出"),
                      ),
                    ),
              ),
            )
          : h(
              "div",
              { className: "dmb-setting" },
              h(
                "div",
                { className: "grow" },
                h("div", { className: "name" }, "加入别人的组"),
                h("div", { className: "hint" }, "填对方 PC 的地址（端口 48123，可以省略 http://）和它面板上显示的 6 位邀请码。"),
                h(
                  "div",
                  { className: "dmb-join" },
                  h("input", { className: "dmb-input", placeholder: "http://192.168.1.10:48123", value: url, onChange: (event) => onUrlChange(event.target.value) }),
                  h("input", { className: "dmb-input", placeholder: "6 位邀请码", value: code, onChange: (event) => onCodeChange(event.target.value) }),
                ),
              ),
              h("button", { className: "dmb-btn primary", disabled: busy !== "", onClick: onJoin }, busy === "group-join" ? "加入中…" : "加入"),
            ),
        saved ? h("div", { className: "dmb-saved", style: { marginTop: 10 } }, saved) : null,
      )
    }

    /** 内嵌节点的状态文案与配色（展示用，跟宿主状态名一一对应）。 */
    const TS_PHASE = {
      off: "未启用",
      starting: "启动中",
      running: "已连接",
      "needs-login": "待登录",
      stopped: "已停止",
      error: "出错",
      unknown: "未知",
      "binary-missing": "缺少节点程序"
    }
    const TS_TONE = { running: "ok", starting: "warn", "needs-login": "warn", error: "bad", "binary-missing": "bad" }

    /**
     * 内置 Tailscale 节点卡片（R22 第十刀）。
     *
     * 开关、节点名、状态目录、授权密钥、健康提示、IP/tailnet 胶囊、日志折叠都在这里；
     * 所有写操作只派发回调（`onToggle` / `onHostCommit` / `onDirCommit` / `onKeySave` / `onRestart`），
     * 组件本身不 fetch。
     */
    function TailscaleCard({
      ts,
      busy,
      phase,
      enabled,
      host,
      dir,
      authKey,
      log,
      open,
      hasKey,
      onToggle,
      onHostChange,
      onHostCommit,
      onDirChange,
      onDirCommit,
      onKeyChange,
      onKeySave,
      onRestart,
      onToggleLog
    }) {
      const logLines = Array.isArray(log) ? log : []
      return h(
        "div",
        { className: "dmb-card" },
        h(
          "div",
          { className: "dmb-row", style: { justifyContent: "space-between", marginBottom: 6 } },
          h("div", { className: "dmb-label", style: { marginBottom: 0 } }, "内置 Tailscale 节点"),
          h("span", { className: `dmb-tag ${TS_TONE[phase] || ""}` }, TS_PHASE[phase] || phase),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, "在本机运行 Tailscale 节点"),
            h("div", { className: "hint" }, "开启后这台电脑不用装 Tailscale 客户端，手机在任意网络都能通过 tailnet 直连。"),
          ),
          h("input", {
            className: "dmb-switch",
            type: "checkbox",
            checked: enabled,
            disabled: busy !== "",
            onChange: (event) => onToggle(event.target.checked)
          }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h("div", { className: "grow" }, h("div", { className: "name" }, "节点名"), h("div", { className: "hint" }, "tailnet 里显示的设备名，改完自动重启节点。")),
          h("input", {
            className: "dmb-input",
            style: { width: 176 },
            value: host,
            placeholder: ts.hostname || "dsh-bridge",
            onChange: (event) => onHostChange(event.target.value),
            onBlur: onHostCommit
          }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, "状态目录"),
            h("div", { className: "hint" }, "节点把密钥与日志写在这里；被安全软件拦截时换成可写目录（清空恢复默认）。"),
          ),
          h("input", {
            className: "dmb-input",
            style: { width: 260 },
            value: dir,
            placeholder: ts.stateDir || "",
            onChange: (event) => onDirChange(event.target.value),
            onBlur: onDirCommit
          }),
        ),
        h(
          "div",
          { className: "dmb-setting" },
          h(
            "div",
            { className: "grow" },
            h("div", { className: "name" }, "授权密钥"),
            h(
              "div",
              { className: "hint" },
              hasKey ? "已保存密钥，留空表示不修改。" : "tskey-auth-… 留空则需在浏览器里完成一次登录。",
            ),
          ),
          h("input", {
            className: "dmb-input",
            style: { width: 200 },
            type: "password",
            autoComplete: "off",
            value: authKey,
            placeholder: hasKey ? "已保存" : "tskey-auth-…",
            onChange: (event) => onKeyChange(event.target.value)
          }),
          h("button", { className: "dmb-btn", disabled: busy !== "" || authKey.trim() === "", onClick: onKeySave }, busy === "ts-key" ? "保存中…" : "保存密钥"),
        ),
        ts.error ? h("div", { className: "dmb-alert", style: { marginTop: 10 } }, ts.error) : null,
        ts.authUrl
          ? h(
              "div",
              { className: "dmb-sub", style: { marginTop: 10, lineHeight: 1.6 } },
              "需要在浏览器完成授权：",
              h("a", { href: ts.authUrl, target: "_blank", rel: "noreferrer", style: { color: "#4D6BFE" } }, ts.authUrl),
            )
          : null,
        ts.ip4 || ts.tailnet || ts.listening
          ? h(
              "div",
              { className: "dmb-ips" },
              ts.ip4 ? h("span", { className: "dmb-chip dmb-mono" }, ts.ip4) : null,
              ts.tailnet ? h("span", { className: "dmb-chip" }, ts.tailnet) : null,
              ts.listening && !/^(?:0\.0\.0\.0|\[::\]|):/.test(ts.listening) ? h("span", { className: "dmb-chip dmb-mono" }, ts.listening) : null,
              ts.peers ? h("span", { className: "dmb-chip" }, `tailnet ${ts.peers} 台设备`) : null,
            )
          : null,
        Array.isArray(ts.health) && ts.health.length > 0
          ? h("div", { className: "dmb-alert", style: { marginTop: 10 } }, ts.health.join("；"))
          : null,
        h(
          "div",
          { className: "dmb-actions", style: { marginTop: 12 } },
          h("button", { className: "dmb-btn", disabled: busy !== "" || !enabled, onClick: onRestart }, busy === "ts-restart" ? "重启中…" : "重启节点"),
          logLines.length > 0 ? h("button", { className: "dmb-btn", onClick: onToggleLog }, open ? "收起日志" : "查看日志") : null,
        ),
        open && logLines.length > 0 ? h("div", { className: "dmb-log" }, logLines.slice(-14).join("\n")) : null,
      )
    }


    /**
     * 宿主兼容性横幅。探针在 DSH 启动时跑一次，结果随 /api/setup/state 下发：
     * ok=false 说明必需接口缺失/签名变了，主链路是坏的；只有 warnings 说明是降级。
     */
    function compatNotice(snap) {
      const compat = snap && snap.compatibility ? snap.compatibility : null
      if (compat === null) return null
      const problems = Array.isArray(compat.problems) ? compat.problems : []
      const warnings = Array.isArray(compat.warnings) ? compat.warnings : []
      const fatal = compat.ok !== true
      if (!fatal && warnings.length === 0) return null
      const lines = fatal ? problems : warnings
      // 只有「真的不兼容」才用红色告警；单纯降级用中性提示，别把可选能力缺失渲染成故障。
      return h(
        "div",
        fatal ? { className: "dmb-alert" } : { className: "dmb-notice" },
        h(
          "div",
          { style: { fontWeight: 600, marginBottom: 4 } },
          fatal ? "宿主接口不兼容，部分功能不可用" : "宿主接口有降级（不影响主链路）",
        ),
        h("div", null, String(compat.summary || "")),
        lines.length > 0
          ? h(
              "ul",
              { style: { margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.5 } },
              lines.map((line, index) => h("li", { key: index }, String(line))),
            )
          : null,
        h(
          "div",
          { style: { marginTop: 6, opacity: 0.8 } },
          fatal
            ? "手机端的任务/审批等功能会跟着失效。换回与该桥接版本匹配的 DSH，或升级桥接后重启桌面端。"
            : "主链路仍可用；上面这些功能会缺。完整清单见「运行日志」，重启 DSH 会重新检查。",
        ),
      )
    }

    function PanelBody({ embedded, onClose }) {
      const [snap, setSnap] = useState(null)
      const [form, setForm] = useState(null)
      const [error, setError] = useState("")
      const [actionError, setActionError] = useState(null)
      const [saved, setSaved] = useState("")
      const [busy, setBusy] = useState("")
      const [base, setBase] = useState(BASE)
      const [now, setNow] = useState(Date.now())
      const csrf = useRef("")
      const [tsHost, setTsHost] = useState("")
      const [tsDir, setTsDir] = useState("")
      const [tsKey, setTsKey] = useState("")
      const [tsOpen, setTsOpen] = useState(false)
      const [groupUrl, setGroupUrl] = useState("")
      const [groupCode, setGroupCode] = useState("")
      const [logOpen, setLogOpen] = useState(false)
      const [logText, setLogText] = useState("")
      const [logBusy, setLogBusy] = useState(false)

      const load = useCallback(async () => {
        try {
          const data = await api("/api/setup/state")
          csrf.current = data.csrf || ""
          setSnap(data)
          setError("")
          setTsHost((current) => current || data.tailscale?.hostname || "")
          setTsDir((current) => current || data.tailscale?.stateDir || "")
          setForm((current) => current || {
            phoneFirst: data.settings.phoneFirst !== false,
            discovery: data.settings.discovery !== false,
            approvalTimeoutMs: data.settings.approvalTimeoutMs || 120000,
            questionTimeoutMs: data.settings.questionTimeoutMs || 120000,
            planReviewTimeoutMs: data.settings.planReviewTimeoutMs || 180000,
            collabWorkspaceId: data.settings.collabWorkspaceId || "",
            collabRoot: data.settings.collabRoot || "",
            workspaceRoot: data.settings.workspaceRoot || "",
          })
        } catch (cause) {
          setError(`${cause.message || "桥接未响应"}（${BASE}）`)
        }
      }, [])

      /**
       * 改「桥接地址」：立刻记住并用新地址重连一次。
       * 端口写错也不会丢——下次启动仍会用这个地址再试，错误信息里带着实际地址，
       * 方便和 cordis.patch.yml 的 port 对照。
       */
      const changeBase = useCallback(
        (value) => {
          const next = normalizeBridgeBase(value)
          setBase(value)
          BASE = next || DEFAULT_BASE
          rememberBridgeBase(BASE)
          void load()
        },
        [load],
      )

      useEffect(() => {
        void load()
        const poll = setInterval(() => {
          if (typeof document === "undefined" || document.visibilityState !== "hidden") void load()
        }, 3000)
        return () => clearInterval(poll)
      }, [load])

      useEffect(() => {
        const tick = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(tick)
      }, [])

      useEffect(() => {
        if (!saved) return undefined
        const timer = setTimeout(() => setSaved(""), 2200)
        return () => clearTimeout(timer)
      }, [saved])

      const post = useCallback(
        async (label, path, body) => {
          setBusy(label)
          setActionError(null)
          try {
            const result = await api(path, {
              method: "POST",
              headers: { "content-type": "application/json", "x-dsh-csrf": csrf.current },
              body: JSON.stringify(body || {}),
            })
            await load()
            setActionError(null)
            return result
          } catch (cause) {
            // 操作失败只写进 actionError：它常驻在对应卡片里，且不会被 3 秒轮询清掉，
            // 也不会把顶部状态灯带成「桥接未运行」。
            setActionError({ label, message: cause.message || "操作失败" })
            return null
          } finally {
            setBusy("")
          }
        },
        [load],
      )

      const refreshCode = useCallback(async () => {
        setBusy("code")
        setActionError(null)
        try {
          const result = await api("/api/setup/code", {
            method: "POST",
            headers: { "content-type": "application/json", "x-dsh-csrf": csrf.current },
            body: "{}",
          })
          setSnap((current) => (current ? { ...current, code: result.code, codeExpiresAt: result.expiresAt } : current))
        } catch (cause) {
          setActionError({ label: "code", message: cause.message || "刷新配对码失败" })
        } finally {
          setBusy("")
        }
      }, [])

      const saveSettings = useCallback(async () => {
        if (!form) return
        const result = await post("save", "/api/setup/settings", form)
        if (result) setSaved("已保存")
      }, [form, post])

      const copyDeviceId = useCallback(async () => {
        if (!snap || !navigator.clipboard) return
        try {
          await navigator.clipboard.writeText(snap.deviceId || "")
          setSaved("设备 ID 已复制")
        } catch (_) {
          setSaved("复制失败")
        }
      }, [snap])

      // 只查 GitHub 上最新的 release，不自动下载：PC 侧要升级还得重装插件包。
      const checkUpdate = useCallback(async () => {
        await post("update", "/api/setup/update", { force: true })
      }, [post])

      // 日志导出走 loopback 的 /api/setup/logs：PC 面板和桥接同机，不需要 token。
      const loadLogs = useCallback(async () => {
        setLogBusy(true)
        try {
          const response = await fetch(`${BASE}/api/setup/logs?lines=600`, { cache: "no-store" })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          setLogText(await response.text())
        } catch (cause) {
          setLogText(`读取日志失败：${cause.message || cause}`)
        } finally {
          setLogBusy(false)
        }
      }, [])

      const toggleLogs = useCallback(() => {
        setLogOpen((open) => {
          if (!open) void loadLogs()
          return !open
        })
      }, [loadLogs])

      const copyLogs = useCallback(async () => {
        if (!navigator.clipboard) return
        try {
          await navigator.clipboard.writeText(logText)
          setSaved("运行日志已复制")
        } catch (_) {
          setSaved("复制失败")
        }
      }, [logText])

      const copyEndpoint = useCallback(async (endpoint) => {
        if (!navigator.clipboard) return
        try {
          await navigator.clipboard.writeText(`${endpoint.address}:${snap?.port ?? ""}`)
          setSaved(endpoint.kind === "tailscale" ? "Tailscale 地址已复制" : "局域网地址已复制")
        } catch (_) {
          setSaved("复制失败")
        }
      }, [snap])

      const left = snap && snap.codeExpiresAt
        ? Math.max(0, Math.floor((new Date(snap.codeExpiresAt).getTime() - now) / 1000))
        : 0
      const total = 120
      const percent = Math.max(0, Math.min(100, (left / total) * 100))
      const online = Boolean(snap) && !error
      const actionLabel = actionError ? String(actionError.label || "") : ""
      const groupError = actionLabel.startsWith("group") ? actionError.message : ""
      const settingsError = actionLabel === "save" || actionLabel.startsWith("ts") ? actionError.message : ""
      const updateError = actionLabel === "update" ? actionError.message : ""
      const otherError = actionError !== null && groupError === "" && settingsError === "" && updateError === "" ? actionError.message : ""
      const ts = snap ? snap.tailscale ?? null : null
      const tsPhase = ts ? ts.phase || "off" : "off"
      const tsEnabled = ts ? ts.enabled === true : false
      const tsLog = ts && Array.isArray(ts.log) ? ts.log : []
      const update = snap && snap.update ? snap.update : null

      return h(
        "div",
        null,
        !embedded
          ? h(
              "div",
              { className: "dmb-head" },
              h(
                "div",
                null,
                h("div", { className: "dmb-title" }, "手机远控"),
                h("div", { className: "dmb-sub" }, "DSH 局域网桥接 · Android 配对与设备管理"),
              ),
              h("button", { className: "dmb-close", onClick: onClose, "aria-label": "关闭", title: "关闭" }, "×"),
            )
          : null,
        h(
          "div",
          { className: "dmb-body", style: embedded ? { padding: 0, gap: 14 } : null },
          h(
            "div",
            { style: { display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" } },
            h(Status, { ok: online, text: online ? `桥接运行中 · ${bridgePort()}` : "桥接未运行" }),
            snap ? h("span", { className: "dmb-sub" }, `${snap.clients || 0} 台手机在线`) : null,
          ),
          error ? h("div", { className: "dmb-alert" }, `${error}。DSH 里的桥接服务没有响应，重启桌面端后再看这里。`) : null,
          otherError ? h("div", { className: "dmb-alert" }, otherError) : null,
          snap ? compatNotice(snap) : null,
          snap
            ? h(
                "div",
                { className: "dmb-card" },
                h(
                  "div",
                  { className: "dmb-grid" },
                  h("div", null, h("div", { className: "dmb-label" }, "设备 ID"), h("div", { className: "dmb-value dmb-mono" }, snap.deviceId || "—")),
                  h("div", null, h("div", { className: "dmb-label" }, "主机名"), h("div", { className: "dmb-value" }, snap.hostName || "—")),
                  h("div", null, h("div", { className: "dmb-label" }, "服务端口"), h("div", { className: "dmb-value dmb-mono" }, String(snap.port || "—"))),
                  h("div", null, h("div", { className: "dmb-label" }, "已连接手机"), h("div", { className: "dmb-value" }, `${snap.clients || 0} 台`)),
                ),
                h(
                  "div",
                  { className: "dmb-ips" },
                  (snap.endpoints || []).map((endpoint) =>
                    h(
                      "button",
                      {
                        key: endpoint.url,
                        className: "dmb-chip dmb-mono",
                        title: "点击复制地址",
                        onClick: () => copyEndpoint(endpoint),
                      },
                      `${endpoint.kind === "tailscale" ? "Tailscale" : "局域网"} ${endpoint.address}:${snap.port}`,
                    ),
                  ),
                  h("button", { className: "dmb-btn", onClick: copyDeviceId, disabled: busy !== "" }, "复制设备 ID"),
                ),
                h(
                  "div",
                  { className: "dmb-sub", style: { marginTop: 8, lineHeight: 1.6 } },
                  "手机在局域网内会自动走局域网地址；离开局域网后，如果手机和电脑登录同一个 Tailscale，会自动切换到 Tailscale 地址。",
                ),
              )
            : null,
          snap && ts
            ? h(TailscaleCard, {
                ts,
                busy,
                phase: tsPhase,
                enabled: tsEnabled,
                host: tsHost,
                dir: tsDir,
                authKey: tsKey,
                log: tsLog,
                open: tsOpen,
                hasKey: Boolean(snap.settings?.hasTailscaleAuthKey),
                onToggle: async (next) => {
                  await post("ts-toggle", "/api/setup/tailscale", { action: next ? "enable" : "disable" })
                },
                onHostChange: setTsHost,
                onHostCommit: async () => {
                  const value = tsHost.trim()
                  if (value === "" || value === (ts.hostname || "")) return
                  await post("ts-host", "/api/setup/tailscale", { action: "hostname", value })
                },
                onDirChange: setTsDir,
                onDirCommit: async () => {
                  const value = tsDir.trim()
                  if (value === (ts.stateDir || "")) return
                  await post("ts-dir", "/api/setup/tailscale", { action: "statedir", value })
                },
                onKeyChange: setTsKey,
                onKeySave: async () => {
                  const value = tsKey.trim()
                  if (value === "") return
                  if (await post("ts-key", "/api/setup/tailscale", { action: "authkey", value })) setTsKey("")
                },
                onRestart: async () => {
                  await post("ts-restart", "/api/setup/tailscale", { action: "restart" })
                },
                onToggleLog: () => setTsOpen(!tsOpen),
              })
            : null,
          snap
            ? h(
                "div",
                { className: "dmb-card dmb-pair" },
                h(
                  "div",
                  null,
                  h("div", { className: "dmb-label" }, "配对码"),
                  h("div", { className: "dmb-code" }, formatCode(snap.code)),
                  h("div", { className: "dmb-count" }, left > 0 ? `剩余 ${left} 秒，配对成功后自动轮换` : "已过期，点击刷新"),
                  h("div", { className: "dmb-bar" }, h("i", { style: { width: `${percent}%` } })),
                ),
                h(
                  "div",
                  { className: "dmb-actions" },
                  h("button", { className: "dmb-btn primary", onClick: refreshCode, disabled: busy !== "" }, busy === "code" ? "刷新中…" : "刷新配对码"),
                ),
              )
            : null,
          snap
            ? h(DevicesCard, {
                devices: snap.devices || [],
                busy,
                onRevoke: async (device) => {
                  if (!window.confirm(`撤销 ${device.name || "该设备"} 的配对？`)) return
                  await post("revoke", "/api/setup/revoke", { deviceId: device.id })
                },
              })
            : null,
          snap
            ? h(GroupCard, {
                group: snap.group,
                busy,
                error: groupError,
                saved,
                url: groupUrl,
                code: groupCode,
                onUrlChange: setGroupUrl,
                onCodeChange: setGroupCode,
                onCreate: async () => {
                  const result = await post("group-create", "/api/setup/group", { action: "create" })
                  if (result) setSaved("绑定组已创建")
                },
                onLeave: async () => {
                  if (!window.confirm("退出绑定组？本机将不再与其他 PC 协作。")) return
                  await post("group-leave", "/api/setup/group", { action: "leave" })
                },
                onInvite: async () => {
                  const result = await post("group-invite", "/api/setup/group", { action: "invite" })
                  if (result) setSaved("邀请码已生成")
                },
                onForget: async (peer) => {
                  if (!window.confirm(`把 ${peer.name || peer.deviceId} 移出绑定组？`)) return
                  await post("group-forget", "/api/setup/group", { action: "forget", deviceId: peer.deviceId })
                },
                onJoin: async () => {
                  const parsed = parseGroupUrl(groupUrl)
                  const code = groupCode.replace(/\D/g, "")
                  if (parsed.error !== "") {
                    setActionError({ label: "group-join", message: parsed.error })
                    return
                  }
                  if (code.length !== 6) {
                    setActionError({ label: "group-join", message: "邀请码是 6 位数字，请核对对方面板上的码" })
                    return
                  }
                  const result = await post("group-join", "/api/setup/group", { action: "join", baseUrl: parsed.url, code })
                  if (result) {
                    setGroupUrl("")
                    setGroupCode("")
                    setSaved("已加入绑定组")
                  }
                },
              })
            : null,
          snap && form
            ? h(BridgeSettingsCard, {
                workspaces: snap.workspaces || [],
                form,
                error: settingsError,
                busy,
                saved,
                onPatch: (patch) => setForm({ ...form, ...patch }),
                onSave: saveSettings,
                bridgeBase: base,
                onBaseChange: changeBase,
              })
            : null,
          snap
            ? h(LogCard, {
                logsPath: snap.logs?.path,
                open: logOpen,
                busy: logBusy,
                text: logText,
                onToggle: toggleLogs,
                onCopy: copyLogs,
                onRefresh: loadLogs,
                baseUrl: BASE,
              })
            : null,
          snap
            ? h(UpdateCard, {
                version: snap.version,
                update,
                busy,
                error: updateError,
                onCheck: checkUpdate,
              })
            : null,
          snap
            ? h(
                "div",
                { className: "dmb-foot" },
                h("span", null, "撤销全部设备后，所有手机需要重新配对。"),
                h(
                  "button",
                  {
                    className: "dmb-btn danger",
                    disabled: busy !== "",
                    onClick: async () => {
                      if (!window.confirm("撤销全部设备并轮换配对码？")) return
                      await post("reset", "/api/setup/reset")
                    },
                  },
                  "工厂重置",
                ),
              )
            : null,
        ),
      )
    }

    class Guard extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error) {
        try {
          console.error("[dsh-mobile-bridge] panel crashed:", error)
        } catch (_) {}
      }

      render() {
        if (this.state.error) return this.props.fallback(this.state.error)
        return this.props.children
      }
    }


    function SidebarAction() {
      const [open, setOpen] = useState(false)
      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => {
          if (event.key === "Escape") setOpen(false)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
      }, [open])

      const dialog = open
        ? h(
            "div",
            {
              className: "dmb-backdrop",
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) setOpen(false)
              },
            },
            h("div", { className: "dmb-panel", role: "dialog", "aria-modal": "true", "aria-label": "手机远控" }, h(Guard, { fallback: (error) => h(ErrorPanel, { error, onClose: () => setOpen(false) }) }, h(PanelBody, { onClose: () => setOpen(false) }))),
          )
        : null

      return h(
        React.Fragment,
        null,
        h("button", { className: "dmb-side", onClick: () => setOpen(true), title: "手机远控" }, h(PhoneIcon), h("span", null, "手机远控")),
        dialog
          ? ReactDOM && typeof ReactDOM.createPortal === "function"
            ? ReactDOM.createPortal(dialog, document.body)
            : dialog
          : null,
      )
    }

    function SafeSidebarAction() {
      return h(
        Guard,
        {
          fallback: (error) =>
            h(
              "button",
              { className: "dmb-side", title: `手机远控面板异常：${String(error?.message || error)}` },
              h(PhoneIcon),
              h("span", null, "手机远控"),
            ),
        },
        h(SidebarAction),
      )
    }

    function SettingsCard() {
      return h("div", { className: "dmb-embedded" }, h(PanelBody, { embedded: true }))
    }

    /**
     * 设置页条目（`settings.section`）的内容。
     *
     * 0.2.x 的 `settings.plugins.tab` 是「每个 tab 都渲染一次、由组件按 `only` 过滤」，
     * 0.3.0-rc.1 起改成 `settings.section`：slot 自己按 id 分发，本组件只会收到自己
     * 那一条，外加上下文给的 `close()`（离开设置，或在插件页返回上一级）。所以这里
     * 不再需要过滤，也不需要理会 `close`——面板本身没有跳转动作。
     */
    function SafeSettingsCard() {
      return h(Guard, { fallback: (error) => h(ErrorPanel, { error }) }, h(SettingsCard))
    }

    function apply(ctx) {
      ensureStyle()
      ctx.slots.inject("sidebar.footer.action", () =>
        ctx.slots.register(
          {
            name: "sidebar.footer.action",
            id: "dsh-mobile-bridge-sidebar",
            order: 20,
            inject: () => ({}),
          },
          SafeSidebarAction,
        ),
      )
      // 0.2.2-rc.3 删掉了「设置 → 内置插件」和 settings.plugins.tab；
      // 插件自己的设置页改为 settings.section 条目（外壳用 settings.section.view Factory
      // 渲染）。设置导航里有一页；插件页上 bundle 那一行也会认领它（行模块名 == 注册包名，
      // 且该行没有 plugins.row.config），所以两处入口都来自这一处注册。
      ctx.slots.inject("settings.section", () =>
        ctx.slots.register(
          {
            name: "settings.section",
            id: "dsh-mobile-bridge",
            order: 50,
            label: "手机远控",
          },
          SafeSettingsCard,
        ),
      )
    }

    /**
     * 测试面：bundle 是单文件、内部组件不导出，单测要渲染 PanelBody 只能从这里拿。
     * 只在 Node 侧的假 window 里被读到，DSH 运行时没有任何代码访问它。
     */
    if (typeof window !== "undefined") {
      window.__DMB_TEST__ = { PanelBody, SidebarAction, SettingsCard, SafeSidebarAction, SafeSettingsCard }
    }

    return { apply, inject: ["slots"] }
  },
})
