package com.ts7.dshremote.data

import android.content.Context
import android.util.Log
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * 配对凭据的静态加密。
 *
 * 之前 token 明文存在 SharedPreferences 里：手机 root、备份被拉走、或者任何能读到
 * `/data/data/com.ts7.dshremote/shared_prefs/dsh_remote.xml` 的东西都能直接拿到它。
 *
 * 现在写进 `EncryptedSharedPreferences`（主密钥在 Android Keystore 里，键名 AES256-SIV、
 * 值 AES256-GCM）。老版本留下的明文文件会在启动时迁过去并清空。
 *
 * 0.9.22（SEC-04）：Keystore 不可用时**不再静默退回明文写**。
 *   - 读：仍然可以读老明文文件（迁移与排障需要），但 `isEncrypted` 会是 false；
 *   - 写：只走加密存储，`writer()` 返回 null 就拒绝落盘，并把原因记到 `lastError`，
 *     设置页会显示一条警告。凭据留在内存里，用户修好设备（重装/解锁/恢复 Keystore）
 *     后重新配对即可。
 */
object SecureStorage {
    private const val TAG = "secure"

    /** 加密后的存储文件；与老的明文文件 [HostStore.PREFS] 并存，迁移完就把老文件清空。 */
    const val SECURE_PREFS = "dsh_remote_secure"

    /** 迁移时搬运的键（布尔型的展示偏好不搬，它不敏感）。 */
    private val MIGRATED_KEYS = listOf(
        HostStore.KEY_HOSTS,
        HostStore.KEY_ACTIVE,
        HostStore.KEY_LEGACY_BASE_URL,
        HostStore.KEY_LEGACY_TOKEN,
        HostStore.KEY_LEGACY_DEVICE_ID
    )

    @Volatile
    private var encrypted = false

    @Volatile
    private var lastErrorValue: String? = null

    /** 当前是否真的用上了加密存储；面板/日志据此提示。 */
    val isEncrypted: Boolean get() = encrypted

    /** 最近一次存储失败的可读原因（null 表示正常）。设置页据此显示警告。 */
    val lastError: String? get() = lastErrorValue

    /**
     * 取加密存储；创建失败时退回**只读**的明文视图（并记一条警告）。
     * 这个入口只用于读取、迁移与清空——写入请用 [writer]。
     */
    fun store(context: Context): KeyValueStore {
        writer(context)?.let { return it }
        return KeyValueStore.of(context.applicationContext.getSharedPreferences(HostStore.PREFS, Context.MODE_PRIVATE))
    }

    /**
     * 只返回真正加密的存储；Keystore 不可用时返回 null。
     * 调用方（[HostStore.save]）据此拒绝写入，避免把 token 悄悄落成明文。
     */
    fun writer(context: Context): KeyValueStore? {
        return try {
            val masterKey = MasterKey.Builder(context.applicationContext)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            val prefs = EncryptedSharedPreferences.create(
                context.applicationContext,
                SECURE_PREFS,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
            encrypted = true
            lastErrorValue = null
            KeyValueStore.of(prefs)
        } catch (failure: Throwable) {
            encrypted = false
            Log.w(TAG, "encrypted prefs unavailable; refusing to persist credentials in plain text", failure)
            reportBlocked("加密存储不可用（${failure.javaClass.simpleName}），配对凭据不会保存到本机")
            null
        }
    }

    /** 记录"本该写入但被拒绝"的原因；不落盘、不抛异常，交给 UI 展示。 */
    fun reportBlocked(reason: String) {
        lastErrorValue = reason
        RunLog.error(TAG, reason)
    }

    /**
     * 把明文存储里的配对凭据搬到加密存储，然后清掉明文。
     *
     * 0.9.22：先确认写入成功再删明文——旧实现无论写没写进去都删，Keystore 抖动时会
     * 直接丢配对记录。
     *
     * @return 实际搬过去的键数量（0 表示无需迁移或迁移失败）。
     */
    fun migrate(plain: KeyValueStore, secure: KeyValueStore): Int {
        var moved = 0
        for (key in MIGRATED_KEYS) {
            val value = plain.getString(key) ?: continue
            if (secure.getString(key) == null) {
                secure.putString(key, value)
                if (secure.getString(key) != value) {
                    reportBlocked("写入加密存储失败，已保留明文副本：$key")
                    continue
                }
                moved += 1
            }
            plain.putString(key, null)
        }
        return moved
    }

    /** 启动时调用一次：有老数据就迁移；加密不可用时**原地不动**并报错。 */
    fun migrateIfNeeded(context: Context): Int {
        val plain = KeyValueStore.of(
            context.applicationContext.getSharedPreferences(HostStore.PREFS, Context.MODE_PRIVATE)
        )
        val secure = writer(context)
        if (secure == null) {
            reportBlocked("加密存储不可用，暂不迁移历史凭据（原明文文件保持不动，修好设备后再启动一次）")
            return 0
        }
        if (secure.getString(HostStore.KEY_HOSTS) != null && plain.getString(HostStore.KEY_HOSTS) == null) {
            return 0
        }
        val moved = migrate(plain, secure)
        if (moved > 0) RunLog.info(TAG, "已把 $moved 个明文键迁到加密存储")
        return moved
    }

    /** 彻底清空配对凭据（用户重置 / 全部解绑）。加密与明文两处都清。 */
    fun wipe(context: Context) {
        val secure = store(context)
        val plain = KeyValueStore.of(
            context.applicationContext.getSharedPreferences(HostStore.PREFS, Context.MODE_PRIVATE)
        )
        for (key in MIGRATED_KEYS + listOf(SessionPrefs.KEY_SHOW_DETAILS)) {
            secure.putString(key, null)
            plain.putString(key, null)
        }
        lastErrorValue = null
        RunLog.info(TAG, "配对凭据已从本机清除")
    }
}
