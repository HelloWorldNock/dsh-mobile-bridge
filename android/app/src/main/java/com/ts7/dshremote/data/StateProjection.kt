package com.ts7.dshremote.data

/**
 * 状态投影里"需要判断"的那几处（0.9.24 · STA-01 续）。
 *
 * `sync()` 的大部分工作是字段搬运，真正有分支的只有三件事：当前主机怎么定、
 * 当前会话是不是被归档了、哪些主机要进待办列表。把它们抽成纯函数，投影的正确性
 * 就能在不拉起 Repository 的情况下断言；字段搬运仍然留在 `sync()` 里。
 */
internal object StateProjection {
    /**
     * 当前主机：指向的还在就用它，否则退回最后一个。
     * "最后一个"是刻意的——`runtimes` 是 LinkedHashMap，最后加入的那台是用户刚配的。
     */
    fun resolveActiveId(current: String?, available: List<String>): String? =
        if (current != null && available.contains(current)) current else available.lastOrNull()

    /** 当前打开的会话是否处于「已归档」：决定详情页是否显示归档横幅与「取消归档」菜单。 */
    fun isActiveArchived(activeSessionId: String?, archived: Set<String>): Boolean =
        activeSessionId != null && archived.contains(activeSessionId)
}
