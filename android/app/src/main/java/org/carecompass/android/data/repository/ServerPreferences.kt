package org.carecompass.android.data.repository

import android.content.Context
import org.carecompass.android.data.model.ServerConfig

class ServerPreferences(context: Context) {
    private val prefs = context.getSharedPreferences("care_compass_prefs", Context.MODE_PRIVATE)

    fun load(): ServerConfig = ServerConfig(
        baseUrl = prefs.getString(KEY_BASE_URL, ServerConfig.DEFAULT_LIVE_URL)
            ?: ServerConfig.DEFAULT_LIVE_URL,
        offlineOnly = prefs.getBoolean(KEY_OFFLINE_ONLY, false),
    )

    fun save(config: ServerConfig) {
        prefs.edit()
            .putString(KEY_BASE_URL, config.baseUrl.trim())
            .putBoolean(KEY_OFFLINE_ONLY, config.offlineOnly)
            .apply()
    }

    private companion object {
        const val KEY_BASE_URL = "server_base_url"
        const val KEY_OFFLINE_ONLY = "offline_only"
    }
}
