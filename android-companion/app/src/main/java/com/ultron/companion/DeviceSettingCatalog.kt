package com.ultron.companion

data class DeviceSettingAction(
    val id: String,
    val title: String,
    val intentAction: String
)

/**
 * Safe shortcuts only. These launch Android-owned settings screens and do not
 * attempt to bypass platform restrictions or silently change protected state.
 */
object DeviceSettingCatalog {
    val actions = listOf(
        DeviceSettingAction("wifi", "Wi-Fi settings", "android.settings.WIFI_SETTINGS"),
        DeviceSettingAction("bluetooth", "Bluetooth settings", "android.settings.BLUETOOTH_SETTINGS"),
        DeviceSettingAction("display", "Display settings", "android.settings.DISPLAY_SETTINGS"),
        DeviceSettingAction("sound", "Sound settings", "android.settings.SOUND_SETTINGS"),
        DeviceSettingAction("general", "System settings", "android.settings.SETTINGS")
    )
}
