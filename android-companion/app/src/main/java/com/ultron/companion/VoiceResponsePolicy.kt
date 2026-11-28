package com.ultron.companion

/** Offline, deterministic spoken feedback for allowlisted commands. */
object VoiceResponsePolicy {
    fun response(command: VoiceCommand, language: String): String {
        val bengali = language == "bn"
        return when (command) {
            VoiceCommand.SHOW_TASKS -> if (bengali) "আপনার কাজের তালিকা খুলছি।" else "Opening your task list."
            VoiceCommand.OPEN_DEVICE_SETTINGS -> if (bengali) "অ্যান্ড্রয়েড সেটিংস খুলছি।" else "Opening Android settings."
            VoiceCommand.SHOW_PRIVACY -> if (bengali) "আপনার প্রাইভেসি সেন্টার খুলছি।" else "Opening your privacy center."
            VoiceCommand.HELP -> if (bengali) "আমি কাজ, সেটিংস, প্রাইভেসি এবং সাহায্যের কমান্ড বুঝতে পারি।" else "I understand commands for tasks, settings, privacy, and help."
            VoiceCommand.UNKNOWN -> if (bengali) "দুঃখিত, এই কমান্ডটি সমর্থিত নয়।" else "Sorry, that command is not supported."
        }
    }
}
