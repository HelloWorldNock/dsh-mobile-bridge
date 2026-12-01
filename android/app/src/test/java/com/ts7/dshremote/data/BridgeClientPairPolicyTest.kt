package com.ts7.dshremote.data

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

/**
 * 配对路径的明文策略（0.9.22 · SEC-03）。
 *
 * 配对是唯一一条"还没有 token 就已经在发凭据"的路径：往公网 http 地址配对，
 * 6 位配对码与返回的设备 token 都会明文出门。这里钉住"先过策略、再发请求"。
 */
class BridgeClientPairPolicyTest {
    @Test
    fun `refuses to pair over cleartext to a public host`() {
        val error = assertThrows(ApiException::class.java) {
            runBlocking {
                BridgeClient.pair(
                    rawBaseUrl = "http://8.8.8.8:48123",
                    code = "123456",
                    installId = "i1",
                    deviceName = "phone",
                    model = "test",
                    appVersion = "0.9.22"
                )
            }
        }
        assertEquals(NetworkPolicy.BLOCKED_CODE, error.code)
    }

    @Test
    fun `lan address passes the same gate that pair uses`() {
        // 不走真实网络：直接断言配对用的那条判定对私网放行（pair 里的调用是同一函数）。
        assertEquals(null, NetworkPolicy.check("http://192.168.1.5:48123/api/pair"))
        assertEquals(null, NetworkPolicy.check("http://100.101.102.103:48123/api/pair"))
    }
}