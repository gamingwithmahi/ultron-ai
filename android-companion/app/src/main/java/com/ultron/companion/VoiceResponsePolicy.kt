package com.ultron.companion

/** Offline, deterministic feedback that reports recognition without claiming execution. */
object VoiceResponsePolicy {
    fun response(command: VoiceCommand, language: String): String {
        val bengali = language == "bn"
        return when (command) {
            VoiceCommand.SHOW_TASKS -> if (bengali) "আপনার কাজ দেখানোর কমান্ডটি শনাক্ত করেছি। খুলতে Execute চাপুন।" else "I recognized the command to show your tasks. Tap Execute to open them."
            VoiceCommand.OPEN_DEVICE_SETTINGS -> if (bengali) "সেটিংস খোলার কমান্ডটি শনাক্ত করেছি। এগোতে Execute চাপুন।" else "I recognized the command to open settings. Tap Execute to continue."
            VoiceCommand.SHOW_PRIVACY -> if (bengali) "প্রাইভেসি সেন্টার খোলার কমান্ডটি শনাক্ত করেছি। খুলতে Execute চাপুন।" else "I recognized the command to open Privacy Center. Tap Execute to open it."
            VoiceCommand.HELP -> if (bengali) "আমি কাজ, সেটিংস, প্রাইভেসি এবং সাহায্যের কমান্ড বুঝতে পারি।" else "I understand commands for tasks, settings, privacy, and help."
            VoiceCommand.UNKNOWN -> if (bengali) "দুঃখিত, এই কমান্ডটি সমর্থিত নয়।" else "Sorry, that command is not supported."
        }
    }
}
