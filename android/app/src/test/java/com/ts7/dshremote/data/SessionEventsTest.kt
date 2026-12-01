package com.ts7.dshremote.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * SSE 事件的状态转换（0.9.24 · STA-01）。
 *
 * 覆盖 `BridgeRepository.handleEvent` 里抽出来的那部分：会话增删改、状态翻转、
 * 流式正文累积与截断、快照里的助手正文、notice 帧分类。
 * 目标是"事件乱序/重复/异常形态都不会把状态搞坏"，而不是复刻网络路径。
 */
class SessionEventsTest {
    private fun session(id: String, running: Boolean = false, updatedAt: Long? = 100L) =
        SessionSummary(id = id, title = "任务 $id", cwd = "F:\\work", updatedAt = updatedAt, running = running)

    private fun item(kind: String?, text: String? = null, phase: String? = null, seq: Long = 0) =
        TimelineItem(seq = seq, kind = kind, text = text, phase = phase)

    @Test
    fun `session updated clears the archived flag and keeps order`() {
        val sessions = listOf(session("a", updatedAt = 300), session("b", updatedAt = 200))
        val archived = setOf("b", "gone")

        val next = SessionEvents.applyUpserted(sessions, archived, session("b", updatedAt = 250))

        // upsert 之后按 updatedAt 重排：a(300) 在 b(250) 前面。
        assertEquals(listOf("a", "b"), next.items.map { it.id })
        assertEquals(setOf("gone"), next.archived)
        assertEquals(250L, next.items.last().updatedAt)
    }

    @Test
    fun `session added appends an unknown session without dropping archived ids`() {
        val next = SessionEvents.applyUpserted(listOf(session("a")), setOf("old"), session("new"))

        assertEquals(listOf("new", "a"), next.items.map { it.id })
        assertEquals(setOf("old"), next.archived)
    }

    @Test
    fun `status without a replacement only flips running`() {
        val sessions = listOf(session("a", running = false), session("b", running = false))

        val next = SessionEvents.applyStatus(sessions, "b", true, null)

        assertEquals(listOf(false, true), next.map { it.running })
        assertEquals("任务 b", next[1].title)
    }

    @Test
    fun `status with a replacement upserts the whole summary`() {
        val sessions = listOf(session("a", running = true))
        val replacement = session("a", running = false, updatedAt = 999)

        val next = SessionEvents.applyStatus(sessions, "a", false, replacement)

        assertEquals(1, next.size)
        assertEquals(false, next[0].running)
        assertEquals(999L, next[0].updatedAt)
    }

    @Test
    fun `status for an unknown session without replacement changes nothing`() {
        val sessions = listOf(session("a"))

        assertEquals(sessions, SessionEvents.applyStatus(sessions, "missing", true, null))
    }

    @Test
    fun `activity moves the session to the top by recency`() {
        val sessions = listOf(session("a", updatedAt = 300), session("b", updatedAt = 100))

        val next = SessionEvents.applyActivity(sessions, "b", 500)

        assertEquals(listOf("b", "a"), next.map { it.id })
        assertEquals(500L, next.first().updatedAt)
    }

    @Test
    fun `activity with no timestamp still re-sorts without inventing one`() {
        val sessions = listOf(session("a", updatedAt = 300), session("b", updatedAt = 100))

        val next = SessionEvents.applyActivity(sessions, "b", null)

        assertEquals(listOf("a", "b"), next.map { it.id })
        assertEquals(100L, next[1].updatedAt)
    }

    @Test
    fun `archived removal keeps the id out of the list but marks it archived`() {
        val next = SessionEvents.applyRemoved(listOf(session("a"), session("b")), emptySet(), "b", true)

        assertEquals(listOf("a"), next.items.map { it.id })
        assertEquals(setOf("b"), next.archived)
    }

    @Test
    fun `real removal drops the session and leaves the archived set untouched`() {
        val next = SessionEvents.applyRemoved(listOf(session("a"), session("b")), setOf("x"), "a", false)

        assertEquals(listOf("b"), next.items.map { it.id })
        assertEquals(setOf("x"), next.archived)
    }

    @Test
    fun `only delta text frames are accumulated`() {
        assertTrue(SessionEvents.isStreamingText("delta", "text", "hi"))
        assertFalse(SessionEvents.isStreamingText("end", "text", "hi"))
        assertFalse(SessionEvents.isStreamingText("delta", "tool", "hi"))
        assertFalse(SessionEvents.isStreamingText("delta", "text", null))
        assertFalse(SessionEvents.isStreamingText(null, null, null))
    }

    @Test
    fun `delta accumulates and keeps only the tail`() {
        val merged = SessionEvents.applyDelta("abc", "def")

        assertEquals("abcdef", merged)
        // 超上限时保留末尾：正在渲染的是最新那段。
        assertEquals("efXY", SessionEvents.applyDelta("abcdef", "XY", limit = 4))
    }

    @Test
    fun `snapshot keeps the last assistant text and truncates it`() {
        val items = listOf(
            item("user", "第一句"),
            item("assistant", "中间"),
            item("tool", "工具输出"),
            item("assistant", "最后一句")
        )

        assertEquals("最后一句", SessionEvents.snapshotAssistantText(items))
        assertEquals("最后", SessionEvents.snapshotAssistantText(items, limit = 2))
    }

    @Test
    fun `snapshot without assistant text yields null`() {
        assertNull(SessionEvents.snapshotAssistantText(listOf(item("user", "只有用户"))))
        assertNull(SessionEvents.snapshotAssistantText(emptyList()))
    }

    @Test
    fun `closing an approval drops only that card and is idempotent`() {
        val pending = PendingState(
            approvals = listOf(
                PendingApproval(id = "ap_1", sessionId = "s1", toolName = "bash"),
                PendingApproval(id = "ap_2", sessionId = "s1", toolName = "read")
            )
        )

        val once = SessionEvents.withoutApproval(pending, "ap_1")
        assertEquals(listOf("ap_2"), once.approvals.map { it.id })
        // 重复关闭：第二次调用不再改变任何东西。
        assertEquals(once, SessionEvents.withoutApproval(once, "ap_1"))
    }

    @Test
    fun `closing a question keeps approvals and other questions`() {
        val pending = PendingState(
            approvals = listOf(PendingApproval(id = "ap_1", sessionId = "s1", toolName = "bash")),
            questions = listOf(
                PendingQuestion(id = "q_1", sessionId = "s1"),
                PendingQuestion(id = "q_2", sessionId = "s1")
            )
        )

        val next = SessionEvents.withoutQuestion(pending, "q_1")

        assertEquals(listOf("q_2"), next.questions.map { it.id })
        assertEquals(listOf("ap_1"), next.approvals.map { it.id })
    }

    @Test
    fun `session error keeps the previous reason when the frame carries none`() {
        assertEquals("boom", SessionEvents.applyError(null, "boom"))
        assertEquals("boom", SessionEvents.applyError("boom", null))
        assertEquals("next", SessionEvents.applyError("boom", "next"))
    }

    @Test
    fun `notice frames are classified`() {
        assertEquals(SessionEvents.NoticeAction.REFRESH_PENDING, SessionEvents.noticeAction("attention"))
        assertEquals(SessionEvents.NoticeAction.TURN, SessionEvents.noticeAction("turn-end"))
        assertEquals(SessionEvents.NoticeAction.TURN, SessionEvents.noticeAction("turn-error"))
        assertEquals(SessionEvents.NoticeAction.IGNORE, SessionEvents.noticeAction("whatever"))
        assertEquals(SessionEvents.NoticeAction.IGNORE, SessionEvents.noticeAction(null))
    }
}
