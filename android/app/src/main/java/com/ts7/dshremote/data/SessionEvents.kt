package com.ts7.dshremote.data

/**
 * SSE 事件的状态转换（0.9.24 · STA-01）。
 *
 * 这些逻辑原来内联在 `BridgeRepository.handleEvent` 的 `when` 分支里：只有把整个
 * Repository（Context、ConnectivityManager、SSE 客户端）都拉起来才测得到。抽成纯函数后，
 * 「重复事件、乱序、截断、归档 vs 删除」这些都能直接断言，Repository 只负责编排与上屏。
 *
 * 约定：函数只做数据到数据的转换，不碰 Context、不写日志、不发事件。
 */
internal object SessionEvents {
    /** 流式正文只保留末尾这么多字：够渲染当前一段，又不会无限涨。 */
    const val STREAM_TEXT_LIMIT = 12_000

    /** 给通知用的助手正文上限（与 `SessionSyncManager.ASSISTANT_TEXT_LIMIT` 对齐）。 */
    const val ASSISTANT_TEXT_LIMIT = 4_000

    data class Sessions(val items: List<SessionSummary>, val archived: Set<String>)

    /**
     * `session.added` / `session.updated`：清掉归档标记再 upsert。
     * 先清标记是因为「取消归档」在 PC 侧不会单独发事件，下一个 updated 帧就是信号。
     */
    fun applyUpserted(sessions: List<SessionSummary>, archived: Set<String>, session: SessionSummary): Sessions =
        Sessions(SessionSyncManager.upsertSession(sessions, session), archived - session.id)

    /**
     * `session.status`：带完整 session 就整体 upsert（字段可能变），否则只改 running。
     * 后者是高频帧，避免用一份可能过期的摘要覆盖标题/工作区。
     */
    fun applyStatus(
        sessions: List<SessionSummary>,
        sessionId: String,
        running: Boolean,
        replacement: SessionSummary?
    ): List<SessionSummary> =
        if (replacement != null) {
            SessionSyncManager.upsertSession(sessions, replacement)
        } else {
            sessions.map { if (it.id == sessionId) it.copy(running = running) else it }
        }

    /** `session.activity`：刷新时间并按 recency 重排（`updatedAt` 缺失时只重排）。 */
    fun applyActivity(sessions: List<SessionSummary>, sessionId: String, updatedAt: Long?): List<SessionSummary> =
        SessionSyncManager.sortSessions(
            sessions.map { if (it.id == sessionId && updatedAt != null) it.copy(updatedAt = updatedAt) else it }
        )

    /**
     * `session.removed`：归档只是打标记（会话从列表消失、但当前打开的那份留在屏幕上），
     * 真删除才清归档集合。
     */
    fun applyRemoved(
        sessions: List<SessionSummary>,
        archived: Set<String>,
        sessionId: String,
        isArchived: Boolean
    ): Sessions =
        Sessions(
            sessions.filterNot { it.id == sessionId },
            if (isArchived) archived + sessionId else archived
        )

    /** `assistant.delta` 的准入：只累积流式文本帧。 */
    fun isStreamingText(phase: String?, kind: String?, text: String?): Boolean =
        phase == "delta" && kind == "text" && text != null

    /** 追加流式正文并保留末尾 `limit` 字。 */
    fun applyDelta(current: String, delta: String, limit: Int = STREAM_TEXT_LIMIT): String =
        (current + delta).takeLast(limit)

    /** `session.snapshot` 里最后一条 assistant 正文（给锁屏通知用）。 */
    fun snapshotAssistantText(items: List<TimelineItem>, limit: Int = ASSISTANT_TEXT_LIMIT): String? =
        items.lastOrNull { it.kind == "assistant" }?.text?.take(limit)

    /** `approval.closed`：摘掉一张审批卡。重复帧是无害的（id 不在就是不做事）。 */
    fun withoutApproval(pending: PendingState, id: String): PendingState =
        pending.copy(approvals = pending.approvals.filterNot { it.id == id })

    /** `question.closed`：摘掉一张提问 / 计划审阅卡。 */
    fun withoutQuestion(pending: PendingState, id: String): PendingState =
        pending.copy(questions = pending.questions.filterNot { it.id == id })

    /** `session.error`：空载荷不覆盖已有错误——一帧没带 message 的 error 不该把界面上的原因擦掉。 */
    fun applyError(current: String?, message: String?): String? = message ?: current

    /** `notice` 帧该做什么。 */
    enum class NoticeAction { REFRESH_PENDING, TURN, IGNORE }

    fun noticeAction(kind: String?): NoticeAction = when (kind) {
        // 主机的提醒只是「回头看一眼队列」：卡片本体还得从 /api/pending 拿。
        "attention" -> NoticeAction.REFRESH_PENDING
        "turn-end", "turn-error" -> NoticeAction.TURN
        else -> NoticeAction.IGNORE
    }
}
