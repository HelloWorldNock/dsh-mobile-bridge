package com.ts7.dshremote.data

import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

/**
 * 请求体拼装（0.9.24 · STA-02）。
 *
 * 这些 body 原来是散在 `BridgeClient` 各方法里用 `buildString` 手拼的：字符串靠
 * `json.encodeToString(String.serializer(), …)` 转义，枚举/布尔却直接插值
 * （`"mode":"$mode"`），一旦传进来带引号的取值就会拼出非法 JSON。抽成纯函数后：
 *
 * - 每个字段统一走编码器（`mode` / `action` 也走）；
 * - 可以在 JVM 单测里直接断言"拼出来的就是合法 JSON 且字段对得上"，不必起网络。
 */
internal object RequestBodies {
    private val json: Json get() = JsonConfig.json

    private fun str(value: String): String = json.encodeToString(String.serializer(), value)

    private fun encodeImages(images: List<PromptImage>): String =
        json.encodeToString(ListSerializer(PromptImage.serializer()), images)

    /** `POST /api/sessions/:id/prompt`。text 为空时省略（只发图片也合法）。 */
    fun prompt(text: String, mode: String, images: List<PromptImage>): String = buildString {
        append('{')
        if (text.isNotBlank()) append("\"text\":${str(text)},")
        if (images.isNotEmpty()) append("\"images\":${encodeImages(images)},")
        append("\"mode\":${str(mode)}")
        append('}')
    }

    /** `POST /api/sessions`。workspaceId / cwd / permission / images 都可省。 */
    fun createSession(
        workspaceId: String?,
        cwd: String?,
        prompt: String,
        plan: Boolean,
        permission: String?,
        mode: String,
        images: List<PromptImage>
    ): String = buildString {
        append('{')
        if (workspaceId != null) append("\"workspaceId\":${str(workspaceId)},")
        if (cwd != null) append("\"cwd\":${str(cwd)},")
        append("\"prompt\":${str(prompt)},")
        if (images.isNotEmpty()) append("\"images\":${encodeImages(images)},")
        append("\"plan\":$plan,")
        if (permission != null) append("\"permission\":${str(permission)},")
        append("\"mode\":${str(mode)}")
        append('}')
    }

    /** `POST /api/workspaces`：只发文件夹名，服务端负责清洗与越界拦截。 */
    fun createWorkspace(name: String): String = """{"name":${str(name)}}"""

    /** `POST /api/pair`：配对码先去空白（服务端也会 trim，这里省一次往返失败）。 */
    fun pair(code: String, installId: String, deviceName: String, model: String, appVersion: String): String =
        """{"code":${str(code.trim())},"installId":${str(installId)},"deviceName":${str(deviceName)},"model":${str(model)},"appVersion":${str(appVersion)}}"""

    fun rename(title: String): String = """{"title":${str(title)}}"""

    fun permission(preset: String): String = """{"preset":${str(preset)}}"""

    fun plan(active: Boolean): String = """{"active":$active}"""

    /** `POST /api/group/link`：`selfBaseUrl` 可为空（让对端用探测到的地址回连）。 */
    fun groupLink(peerBaseUrl: String, code: String, selfBaseUrl: String?): String = buildString {
        append('{')
        append("\"peerBaseUrl\":${str(peerBaseUrl)},")
        append("\"code\":${str(code)}")
        if (selfBaseUrl != null) append(",\"selfBaseUrl\":${str(selfBaseUrl)}")
        append('}')
    }

    fun subscribe(sessionId: String): String = """{"sessionId":${str(sessionId)}}"""

    /** 审批结论：只接受 `allow-once` / `reject`（服务端另有校验）。 */
    fun approve(action: String): String = """{"action":${str(action)}}"""

    /** `POST /api/questions/:id`：`custom` 为空时不发这个字段（服务端按"没填"处理）。 */
    fun answer(answers: List<AnswerItem>): String = buildString {
        append("{\"answers\":[")
        answers.forEachIndexed { index, answer ->
            if (index > 0) append(',')
            append('{')
            append("\"id\":${str(answer.id)},")
            append("\"selected\":[")
            answer.selected.forEachIndexed { itemIndex, selected ->
                if (itemIndex > 0) append(',')
                append(str(selected))
            }
            append(']')
            if (!answer.custom.isNullOrBlank()) append(",\"custom\":${str(answer.custom)}")
            append('}')
        }
        append("]}")
    }
}
