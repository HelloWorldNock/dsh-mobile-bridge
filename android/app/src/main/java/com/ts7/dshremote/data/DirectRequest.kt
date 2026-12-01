package com.ts7.dshremote.data

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * 没有会话上下文的一次性 HTTP 请求（通知上的「允许 / 拒绝」就是这一类）。
 *
 * 0.9.22（SEC-03）：以前 [com.ts7.dshremote.notify.ApprovalActionReceiver] 自己 new 一个
 * OkHttpClient 直接 POST，完全绕过 [NetworkPolicy]——只要主机地址被改成公网 http，
 * 设备 token 就明文发出去了。现在所有一次性请求都从这里走，判定规则与 BridgeClient 相同：
 * 私网字面量 / tailnet / 单标签主机名 / 内网后缀允许明文，其余必须 https。
 */
object DirectRequest {
    private const val TAG = "net-direct"

    private val JSON = "application/json; charset=utf-8".toMediaType()

    private val client = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    /**
     * POST 一段 JSON。
     * @return 成功返回 `Result.success(Unit)`；被策略拒绝、网络失败或非 2xx 时返回失败，
     *         失败原因会写进 [RunLog]（tag `net-direct`），不再静默吞掉。
     */
    fun postJson(baseUrl: String, token: String, path: String, json: String): Result<Unit> {
        if (baseUrl.isBlank() || token.isBlank()) {
            return fail("主机地址或凭据为空，跳过请求")
        }
        val url = "${baseUrl.trimEnd('/')}$path"
        NetworkPolicy.check(url)?.let { reason ->
            return fail("拒绝明文请求：$reason")
        }
        return try {
            val request = Request.Builder()
                .url(url)
                .header("Authorization", "Bearer $token")
                .post(json.toRequestBody(JSON))
                .build()
            client.newCall(request).execute().use { response ->
                if (response.isSuccessful) {
                    Result.success(Unit)
                } else {
                    fail("服务端返回 http/${response.code}")
                }
            }
        } catch (error: Exception) {
            fail("请求失败：${error.javaClass.simpleName} ${error.message.orEmpty()}")
        }
    }

    /** 审批结论回填：`action` 只能是 `allow-once` / `reject`。 */
    fun approve(baseUrl: String, token: String, id: String, action: String): Result<Unit> {
        val path = "/api/approvals/${URLEncoder.encode(id, "UTF-8")}"
        return postJson(baseUrl, token, path, """{"action":"$action"}""")
    }

    private fun fail(reason: String): Result<Unit> {
        RunLog.error(TAG, reason)
        return Result.failure(IllegalStateException(reason))
    }
}
