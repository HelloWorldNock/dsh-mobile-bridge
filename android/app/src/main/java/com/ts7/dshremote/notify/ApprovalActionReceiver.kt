package com.ts7.dshremote.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.ts7.dshremote.data.DirectRequest
import com.ts7.dshremote.data.HostStore
import com.ts7.dshremote.data.RunLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * 通知上的「允许一次 / 拒绝」。
 *
 * 0.9.22（SEC-03）：请求统一走 [DirectRequest]，与 BridgeClient 共用同一套
 * [com.ts7.dshremote.data.NetworkPolicy] 判定；以前这里自建 OkHttpClient，
 * 绕过了明文策略。失败原因现在会进 RunLog（设置页可导出），不再静默。
 */
class ApprovalActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(Alerts.EXTRA_ID) ?: return
        val hostId = intent.getStringExtra(Alerts.EXTRA_HOST)
        val action = when (intent.action) {
            Alerts.ACTION_ALLOW -> "allow-once"
            Alerts.ACTION_REJECT -> "reject"
            else -> return
        }
        val pending = goAsync()
        val appContext = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            var resolvedHostId: String? = null
            try {
                val hosts = HostStore.load(appContext)
                val host = hosts.firstOrNull { it.id == hostId }
                    ?: hosts.firstOrNull { it.id == HostStore.activeId(appContext) }
                if (host == null) {
                    RunLog.error(TAG, "通知动作找不到对应主机（hostId=${hostId ?: "null"}），请打开 App 重新配对")
                    return@launch
                }
                resolvedHostId = host.id
                DirectRequest.approve(host.baseUrl, host.token, id, action).onFailure { error ->
                    // 卡片留在通知栏，用户还可以在 App 里重试。
                    RunLog.error(TAG, "审批回填失败（${host.label}）：${error.message.orEmpty()}")
                }
            } catch (error: Exception) {
                RunLog.error(TAG, "审批回填异常：${error.javaClass.simpleName} ${error.message.orEmpty()}")
            } finally {
                resolvedHostId?.let { Alerts.cancelApproval(appContext, it, id) }
                pending.finish()
            }
        }
    }

    private companion object {
        const val TAG = "notify-approval"
    }
}
