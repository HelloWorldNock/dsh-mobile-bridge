package com.ts7.dshremote.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 请求体拼装（0.9.24 · STA-02）。
 *
 * 这些 body 以前是手拼字符串：字符串字段走编码器，`mode` / `action` 却是直接插值。
 * 现在每个字段都过编码器，这里逐个体解析回 JSON 断言——「拼出来是合法 JSON」本身
 * 就是断言的一部分，比"看着对"可靠。
 */
class RequestBodiesTest {
    private fun obj(body: String): JsonObject = Json.parseToJsonElement(body).jsonObject

    private fun JsonObject.str(key: String): String = getValue(key).jsonPrimitive.content

    @Test
    fun `prompt escapes quotes newlines and unicode`() {
        val text = "他说“跑一下”\n然后： F:\\work\\设计 图.png \uD83D\uDE00"
        val body = obj(RequestBodies.prompt(text, "queue", emptyList()))

        assertEquals(text, body.str("text"))
        assertEquals("queue", body.str("mode"))
        assertNull(body["images"])
    }

    @Test
    fun `prompt omits blank text but still sends mode`() {
        val body = obj(RequestBodies.prompt("   ", "steer", emptyList()))

        assertNull(body["text"])
        assertEquals("steer", body.str("mode"))
    }

    @Test
    fun `prompt carries images with their media type`() {
        val body = obj(
            RequestBodies.prompt(
                "看图",
                "queue",
                listOf(PromptImage(data = "QUJD", mediaType = "image/png", name = "a.png"))
            )
        )
        val images = body.getValue("images").jsonArray
        assertEquals(1, images.size)
        assertEquals("QUJD", images[0].jsonObject.str("data"))
        assertEquals("image/png", images[0].jsonObject.str("mediaType"))
        assertEquals("a.png", images[0].jsonObject.str("name"))
    }

    @Test
    fun `createSession keeps optional fields out when absent`() {
        val body = obj(
            RequestBodies.createSession(
                workspaceId = null,
                cwd = null,
                prompt = "画一只鲸鱼",
                plan = false,
                permission = null,
                mode = "queue",
                images = emptyList()
            )
        )

        assertNull(body["workspaceId"])
        assertNull(body["cwd"])
        assertNull(body["permission"])
        assertNull(body["images"])
        assertEquals("画一只鲸鱼", body.str("prompt"))
        assertEquals("false", body.getValue("plan").jsonPrimitive.content)
    }

    @Test
    fun `createSession escapes windows paths`() {
        val cwd = "F:\\AgentWorkProject\\TS0-1 协作目录\\a\"b"
        val body = obj(
            RequestBodies.createSession(null, cwd, "x", true, "workspace-write", "queue", emptyList())
        )

        assertEquals(cwd, body.str("cwd"))
        assertEquals("workspace-write", body.str("permission"))
        assertEquals("true", body.getValue("plan").jsonPrimitive.content)
    }

    @Test
    fun `rename and permission escape their value`() {
        assertEquals("标题\"带引号\"", obj(RequestBodies.rename("标题\"带引号\"")).str("title"))
        assertEquals("danger-full-access", obj(RequestBodies.permission("danger-full-access")).str("preset"))
        assertEquals("true", obj(RequestBodies.plan(true)).getValue("active").jsonPrimitive.content)
        assertEquals("false", obj(RequestBodies.plan(false)).getValue("active").jsonPrimitive.content)
    }

    @Test
    fun `groupLink omits selfBaseUrl when not provided`() {
        val body = obj(RequestBodies.groupLink("http://10.0.0.2:48123", "123456", null))
        assertEquals("http://10.0.0.2:48123", body.str("peerBaseUrl"))
        assertEquals("123456", body.str("code"))
        assertNull(body["selfBaseUrl"])

        val withSelf = obj(RequestBodies.groupLink("http://10.0.0.2:48123", "123456", "http://10.0.0.1:48123"))
        assertEquals("http://10.0.0.1:48123", withSelf.str("selfBaseUrl"))
    }

    @Test
    fun `subscribe wraps the session id`() {
        assertEquals("session-1", obj(RequestBodies.subscribe("session-1")).str("sessionId"))
    }

    @Test
    fun `approve cannot be used to inject json`() {
        val body = obj(RequestBodies.approve("allow-once"))
        assertEquals("allow-once", body.str("action"))

        // 带引号的取值仍然是字符串，不会变成第二个字段。
        val injected = obj(RequestBodies.approve("x\",\"admin\":true"))
        assertEquals("x\",\"admin\":true", injected.str("action"))
        assertEquals(1, injected.size)
    }

    @Test
    fun `answer covers multi select and optional custom`() {
        val body = obj(
            RequestBodies.answer(
                listOf(
                    AnswerItem(id = "q1", selected = listOf("A", "B")),
                    AnswerItem(id = "q2", selected = emptyList(), custom = "自定义 \"答案\"")
                )
            )
        )
        val answers = body.getValue("answers").jsonArray
        assertEquals(2, answers.size)

        val first = answers[0].jsonObject
        assertEquals("q1", first.str("id"))
        assertEquals(2, first.getValue("selected").jsonArray.size)
        assertNull(first["custom"])

        val second = answers[1].jsonObject
        assertEquals("自定义 \"答案\"", second.str("custom"))
        assertEquals(0, second.getValue("selected").jsonArray.size)
    }

    @Test
    fun `pair trims the code and keeps every field`() {
        val body = obj(RequestBodies.pair(" 123456 ", "i1", "phone", "K80", "0.9.22"))

        assertEquals("123456", body.str("code"))
        assertEquals("i1", body.str("installId"))
        assertEquals("phone", body.str("deviceName"))
        assertEquals("K80", body.str("model"))
        assertEquals("0.9.22", body.str("appVersion"))
    }

    @Test
    fun `createWorkspace keeps an awkward folder name intact`() {
        val name = "设计 \"A\" 组"
        assertEquals(name, obj(RequestBodies.createWorkspace(name)).str("name"))
    }

    @Test
    fun `every builder produces a json object`() {
        val bodies = listOf(
            RequestBodies.prompt("t", "queue", emptyList()),
            RequestBodies.createSession(null, "F:\\w", "p", false, null, "queue", emptyList()),
            RequestBodies.rename("t"),
            RequestBodies.permission("read-only"),
            RequestBodies.plan(false),
            RequestBodies.groupLink("http://a:1", "1", null),
            RequestBodies.subscribe("s"),
            RequestBodies.approve("reject"),
            RequestBodies.answer(listOf(AnswerItem("q"))),
            RequestBodies.pair("1", "i", "d", "m", "v"),
            RequestBodies.createWorkspace("w")
        )
        for (body in bodies) {
            assertTrue("不是 JSON 对象：$body", body.trim().startsWith("{") && body.trim().endsWith("}"))
            // 能解析回 JsonObject 就说明转义没坏（带引号/换行/中文都不会撕开结构）。
            assertTrue("解析失败：$body", Json.parseToJsonElement(body) is JsonObject)
        }
    }
}
