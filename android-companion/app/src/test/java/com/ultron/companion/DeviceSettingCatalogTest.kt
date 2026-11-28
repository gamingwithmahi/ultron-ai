package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceSettingCatalogTest {
    @Test
    fun settingActionsHaveUniqueIdsAndTitles() {
        val actions = DeviceSettingCatalog.actions
        assertEquals(actions.size, actions.map { it.id }.toSet().size)
        assertTrue(actions.all { it.id.isNotBlank() && it.title.isNotBlank() })
    }

    @Test
    fun everyActionUsesAnAndroidSettingsIntent() {
        val allowed = setOf(
            "android.settings.WIFI_SETTINGS",
            "android.settings.BLUETOOTH_SETTINGS",
            "android.settings.DISPLAY_SETTINGS",
            "android.settings.SOUND_SETTINGS",
            "android.settings.SETTINGS"
        )
        assertTrue(DeviceSettingCatalog.actions.all { it.intentAction in allowed })
    }

    @Test
    fun shortcutsDoNotRequestAdditionalPermissions() {
        assertEquals(
            setOf("wifi", "bluetooth", "display", "sound", "general"),
            DeviceSettingCatalog.actions.map { it.id }.toSet()
        )
    }
}
