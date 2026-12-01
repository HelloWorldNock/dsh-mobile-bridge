package com.ts7.dshremote.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * `sync()` 投影里需要判断的两处（0.9.24 · STA-01 续）。
 *
 * 多主机场景最容易出的问题是"切到别的主机后状态串线"，根因就在这两个决定上：
 * 当前主机指向谁、当前会话算不算已归档。
 */
class StateProjectionTest {
    @Test
    fun `keeps the current host while it still exists`() {
        assertEquals("b", StateProjection.resolveActiveId("b", listOf("a", "b", "c")))
    }

    @Test
    fun `falls back to the most recently added host when the current one is gone`() {
        // runtimes 是 LinkedHashMap：最后加入的是用户刚配的那台。
        assertEquals("c", StateProjection.resolveActiveId("gone", listOf("a", "b", "c")))
        assertEquals("c", StateProjection.resolveActiveId(null, listOf("a", "b", "c")))
    }

    @Test
    fun `no hosts means no active host`() {
        assertNull(StateProjection.resolveActiveId("a", emptyList()))
        assertNull(StateProjection.resolveActiveId(null, emptyList()))
    }

    @Test
    fun `archived banner only shows for the open session`() {
        val archived = setOf("s1", "s2")

        assertTrue(StateProjection.isActiveArchived("s1", archived))
        assertFalse(StateProjection.isActiveArchived("s3", archived))
        assertFalse(StateProjection.isActiveArchived(null, archived))
        assertFalse(StateProjection.isActiveArchived("s1", emptySet()))
    }

    @Test
    fun `switching hosts does not leak the previous archived flag`() {
        // 主机 A 的会话 s1 已归档；切到主机 B（没归档任何东西）后横幅必须消失。
        val hostA = setOf("s1")
        val hostB = emptySet<String>()

        assertTrue(StateProjection.isActiveArchived("s1", hostA))
        assertFalse(StateProjection.isActiveArchived("s1", hostB))
    }
}
