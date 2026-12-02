package com.ultron.companion

import android.Manifest
import android.app.Activity
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.app.AlertDialog
import android.app.role.RoleManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.telecom.TelecomManager
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Calendar

class MainActivity : Activity() {
    private lateinit var status: TextView
    private var pendingCallNumber: String? = null
    private var pendingDialNumber: String? = null
    private var pendingReminderId: Long? = null
    private var pendingReminderTitle: String? = null
    private var pendingReminderAt: Long? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingCallNumber = savedInstanceState?.getString(STATE_PENDING_CALL)
        pendingDialNumber = savedInstanceState?.getString(STATE_PENDING_DIAL)
        pendingReminderId = savedInstanceState?.getLong(STATE_PENDING_REMINDER_ID)?.takeIf { it > 0L }
        pendingReminderTitle = savedInstanceState?.getString(STATE_PENDING_REMINDER_TITLE)
        pendingReminderAt = savedInstanceState?.getLong(STATE_PENDING_REMINDER_AT)?.takeIf { it > 0L }
        renderDashboard()
        handleDialIntent(intent)
        handleAssistantCommandIntent(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString(STATE_PENDING_CALL, pendingCallNumber)
        outState.putString(STATE_PENDING_DIAL, pendingDialNumber)
        outState.putLong(STATE_PENDING_REMINDER_ID, pendingReminderId ?: -1L)
        outState.putString(STATE_PENDING_REMINDER_TITLE, pendingReminderTitle)
        outState.putLong(STATE_PENDING_REMINDER_AT, pendingReminderAt ?: -1L)
        super.onSaveInstanceState(outState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDialIntent(intent)
        handleAssistantCommandIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        if (::status.isInitialized) refreshStatus()
    }

    private fun renderDashboard() {
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(32))
            setBackgroundColor(0xFF07111D.toInt())
        }
        content.addView(label("ULTRON", 32f, 0xFF67E8F9.toInt()))
        content.addView(label("PERSONAL AI COMPANION", 12f, 0xFF9AB8C9.toInt()))
        content.addView(label("Your phone. Your assistant. Your control.", 15f).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(8), 0, dp(18))
        })

        val statusPanel = panel()
        status = label("", 13f, 0xFFB8D7E5.toInt()).apply {
            gravity = Gravity.START
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        statusPanel.addView(status, match())
        content.addView(statusPanel, match().apply { bottomMargin = dp(18) })

        content.addView(sectionTitle("ASSISTANT COMMAND"))
        val command = EditText(this).apply {
            hint = "Type a supported command (e.g. show tasks / আমার কাজ)"
            setSingleLine(false)
            minLines = 2
            setTextColor(0xFFFFFFFF.toInt())
            setHintTextColor(0xFF7893A5.toInt())
            setBackgroundColor(0xFF142438.toInt())
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        content.addView(command, match().apply { bottomMargin = dp(8) })
        content.addView(Button(this).apply {
            text = "RUN SAFE COMMAND"
            setOnClickListener {
                val rawCommand = command.text.toString()
                val parsedTask = TaskVoiceIntentPolicy.parse(rawCommand)
                val parsed = if (parsedTask != null) VoiceCommand.CREATE_TASK else VoiceCommandPolicy.classify(rawCommand)
                if (parsed == VoiceCommand.UNKNOWN) {
                    showInfo("Command not supported", "ULTRON did not run anything. Try: show tasks, add task [title], open settings, privacy, or help.")
                } else {
                    executeAssistantCommand(parsed, parsedTask?.title, parsedTask?.dueAt)
                }
            }
        }, match())
        content.addView(Button(this).apply {
            text = "START VOICE ASSISTANT"
            setOnClickListener {
                startActivity(Intent(this@MainActivity, VoiceSessionActivity::class.java))
            }
        }, match())
        content.addView(Button(this).apply {
            text = "OPEN LOCAL MEMORY"
            setOnClickListener {
                startActivity(Intent(this@MainActivity, MemoryCenterActivity::class.java))
            }
        }, match())

        content.addView(sectionTitle("PERSONAL ASSISTANT MODULES"))
        AssistantModuleCatalog.modules.forEach { module ->
            val card = panel()
            card.addView(label(module.title, 17f, 0xFF67E8F9.toInt()).apply { gravity = Gravity.START })
            card.addView(label(module.description, 13f, 0xFFB1C6D4.toInt()).apply {
                gravity = Gravity.START
                setPadding(0, dp(6), 0, dp(8))
            })
            val available = module.id == AssistantModuleId.CALLS || module.id == AssistantModuleId.DEVICE || module.id == AssistantModuleId.NOTIFICATIONS || module.id == AssistantModuleId.PRODUCTIVITY
            val stateText = when (module.id) {
                AssistantModuleId.CALLS -> "FOUNDATION AVAILABLE"
                AssistantModuleId.DEVICE -> "BASIC SETTINGS SHORTCUTS AVAILABLE"
                AssistantModuleId.NOTIFICATIONS -> "OPT-IN LOCAL NOTIFICATION COUNTS"
                AssistantModuleId.PRODUCTIVITY -> "LOCAL TASK MANAGER AVAILABLE"
                else -> "PLANNED — NOT ACTIVE"
            }
            card.addView(label(stateText, 10f, if (available) 0xFF80DDAA.toInt() else 0xFFFFC979.toInt()).apply {
                gravity = Gravity.START
            })
            card.setOnClickListener {
                when (module.id) {
                    AssistantModuleId.CALLS -> showCallOptions()
                    AssistantModuleId.DEVICE -> showDeviceControls()
                    AssistantModuleId.NOTIFICATIONS -> showNotificationControls()
                    AssistantModuleId.PRODUCTIVITY -> showProductivityTasks()
                    else -> showInfo(module.title, module.details)
                }
            }
            content.addView(card, match().apply { bottomMargin = dp(10) })
        }

        content.addView(sectionTitle("PRIVACY & SAFETY"))
        content.addView(label(
            "No background microphone capture. No silent message sending. No call recording. Sensitive actions require a clear preview and your approval. Features remain inactive until implemented and explicitly enabled.",
            13f, 0xFFB1C6D4.toInt()
        ).apply { gravity = Gravity.START; setPadding(0, 0, 0, dp(14)) })
        content.addView(actionButton(
            "DEFAULT PHONE APP SETTINGS",
            "Phone role",
            "Choose ULTRON as the default phone app only if you want to use its call interface."
        ), match())
        content.addView(Button(this).apply { text = "ACCESSIBILITY & SCREEN READING"; setOnClickListener { showAccessibilityControls() } }, match())
        content.addView(Button(this).apply { text = "REVIEW SCREEN CONTEXT · GEMINI RELAY"; setOnClickListener { startActivity(Intent(this@MainActivity, ScreenContextReviewActivity::class.java)) } }, match())
        content.addView(Button(this).apply {
            text = "START VISIBLE WAKE-WORD LISTENER"
            setOnClickListener { requestWakeWordStart() }
        }, match())
        content.addView(Button(this).apply {
            text = "STOP WAKE-WORD LISTENER"
            setOnClickListener {
                startService(Intent(this@MainActivity, WakeWordForegroundService::class.java).setAction(WakeWordForegroundService.ACTION_STOP))
            }
        }, match())
        content.addView(Button(this).apply { text = "APPROVAL CENTER · SCREEN ACTIONS"; setOnClickListener { startActivity(Intent(this@MainActivity, ApprovalCenterActivity::class.java)) } }, match())
        content.addView(Button(this).apply { text = "EMAIL & WHATSAPP DRAFT HANDOFF"; setOnClickListener { startActivity(Intent(this@MainActivity, CommunicationDraftActivity::class.java)) } }, match())
        content.addView(Button(this).apply {
            text = "DEVICE HEALTH & TELEMETRY"
            setOnClickListener { startActivity(Intent(this@MainActivity, DeviceTelemetryActivity::class.java)) }
        }, match())
        content.addView(Button(this).apply { text = "SECURE DEVICE IDENTITY & PAIRING"; setOnClickListener { startActivity(Intent(this@MainActivity, DeviceIdentityActivity::class.java)) } }, match())
        content.addView(Button(this).apply { text = "FLOATING ASSISTANT BUBBLE"; setOnClickListener { toggleFloatingAssistant() } }, match())
        content.addView(actionButton(
            "APP PERMISSION SETTINGS",
            "App settings",
            "Open Android's system page for ULTRON permissions and app controls."
        ), match())

        val scroll = ScrollView(this).apply {
            isFillViewport = true
            addView(content)
            setBackgroundColor(0xFF07111D.toInt())
        }
        setContentView(scroll)
        refreshStatus()
    }



    private fun handleAssistantCommandIntent(source: Intent?) {
        val raw = source?.getStringExtra(EXTRA_ASSISTANT_COMMAND) ?: return
        val token = source.getStringExtra(EXTRA_COMMAND_APPROVAL_TOKEN) ?: return
        val command = runCatching { VoiceCommand.valueOf(raw) }.getOrNull() ?: return
        val taskTitle = source.getStringExtra(EXTRA_TASK_TITLE)
        val taskDueAt = source.getLongExtra(EXTRA_TASK_DUE_AT, 0L).takeIf { it > 0L }
        source.removeExtra(EXTRA_ASSISTANT_COMMAND)
        source.removeExtra(EXTRA_COMMAND_APPROVAL_TOKEN)
        source.removeExtra(EXTRA_TASK_TITLE)
        source.removeExtra(EXTRA_TASK_DUE_AT)
        val payload = if (command == VoiceCommand.CREATE_TASK && taskTitle != null) {
            TaskVoiceIntentPolicy.approvalPayload(taskTitle, taskDueAt)
        } else ""
        if (command == VoiceCommand.CREATE_TASK && TaskPolicy.normalizeTitle(taskTitle.orEmpty()) == null) return
        if (taskDueAt != null && !TaskReminderPolicy.isFuture(taskDueAt, System.currentTimeMillis())) return
        if (!CommandApprovalGate.consume(token, command, payload)) return
        executeAssistantCommand(command, taskTitle, taskDueAt)
    }

    private fun executeAssistantCommand(command: VoiceCommand, taskTitle: String? = null, taskDueAt: Long? = null) {
        if (command != VoiceCommand.CREATE_TASK) {
            val memoryStore = LocalMemoryStore(this)
            try {
                memoryStore.recordApprovedCommand(command)
            } finally {
                memoryStore.close()
            }
        }
        when (command) {
            VoiceCommand.SHOW_TASKS -> showProductivityTasks()
            VoiceCommand.CREATE_TASK -> showProductivityTasks(taskTitle, taskDueAt)
            VoiceCommand.OPEN_DEVICE_SETTINGS -> openSystemSettings(
                android.provider.Settings.ACTION_SETTINGS,
                "System settings"
            )
            VoiceCommand.SHOW_PRIVACY -> startActivity(Intent(this, PrivacyCenterActivity::class.java))
            VoiceCommand.HELP -> showInfo(
                "Supported commands",
                "English: show tasks, add task [title], remind me to [task] tomorrow at 9 am, open settings, privacy, help.\nবাংলা: আমার কাজ, নতুন কাজ [নাম], আগামীকাল সকাল ৯টায় [কাজ], সেটিংস খোলো, গোপনীয়তা সেটিংস, সাহায্য।"
            )
            VoiceCommand.UNKNOWN -> showInfo("Command blocked", "This command is not on the safe allowlist.")
        }
    }

    private fun showProductivityTasks(initialTaskTitle: String? = null, initialTaskDueAt: Long? = null) {
        val store = TaskStore(this)
        var activeFilter = TaskQueryPolicy.FILTER_ALL
        val search = EditText(this).apply {
            hint = "Search tasks"
            setSingleLine(true)
            setTextColor(0xFFE8F7FF.toInt())
            setHintTextColor(0xFF8BAFC2.toInt())
        }
        val summary = TextView(this).apply {
            setTextColor(0xFFB1C6D4.toInt())
            textSize = 12f
            setPadding(0, dp(8), 0, dp(8))
        }
        val taskList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        lateinit var renderTasks: () -> Unit
        val listScroll = ScrollView(this).apply {
            addView(taskList)
            isFillViewport = false
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(320)
            )
        }
        val filterButtons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            val choices = listOf(
                "ALL" to TaskQueryPolicy.FILTER_ALL,
                "PENDING" to TaskQueryPolicy.FILTER_PENDING,
                "COMPLETED" to TaskQueryPolicy.FILTER_COMPLETED
            )
            choices.forEach { (label, value) ->
                addView(Button(this@MainActivity).apply {
                    text = label
                    setOnClickListener {
                        activeFilter = value
                        renderTasks()
                    }
                }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            }
        }
        fun editTask(item: LocalTask) {
            val titleInput = EditText(this).apply {
                setSingleLine(true)
                setText(item.title)
                setSelection(text.length)
            }
            var selectedDueAt = item.dueAt
            var selectedPriority = item.priority
            val priorityButton = Button(this).apply {
                text = "PRIORITY: ${TaskPriority.label(selectedPriority).uppercase()}"
                setOnClickListener {
                    val labels = arrayOf("LOW", "NORMAL", "HIGH")
                    AlertDialog.Builder(this@MainActivity)
                        .setTitle("Choose task priority")
                        .setSingleChoiceItems(labels, selectedPriority) { dialog, which ->
                            selectedPriority = which
                            text = "PRIORITY: ${TaskPriority.label(selectedPriority).uppercase()}"
                            dialog.dismiss()
                        }
                        .setNegativeButton("CANCEL", null)
                        .show()
                }
            }
            val dueLabel = TextView(this).apply {
                text = selectedDueAt?.let {
                    "Reminder: " + android.text.format.DateFormat.format("EEE, dd MMM yyyy · HH:mm", it)
                } ?: "No reminder selected"
                setTextColor(0xFFB1C6D4.toInt())
            }
            val dueButton = Button(this).apply {
                text = "CHANGE REMINDER DATE & TIME"
                setOnClickListener {
                    val now = Calendar.getInstance()
                    DatePickerDialog(this@MainActivity, { _, year, month, day ->
                        val selected = Calendar.getInstance().apply {
                            set(Calendar.YEAR, year); set(Calendar.MONTH, month); set(Calendar.DAY_OF_MONTH, day)
                        }
                        TimePickerDialog(this@MainActivity, { _, hour, minute ->
                            selected.set(Calendar.HOUR_OF_DAY, hour); selected.set(Calendar.MINUTE, minute)
                            selected.set(Calendar.SECOND, 0); selected.set(Calendar.MILLISECOND, 0)
                            val timestamp = selected.timeInMillis
                            if (TaskReminderPolicy.isFuture(timestamp, System.currentTimeMillis())) {
                                selectedDueAt = timestamp
                                dueLabel.text = "Reminder: " + android.text.format.DateFormat.format("EEE, dd MMM yyyy · HH:mm", timestamp)
                            } else {
                                showInfo("Invalid reminder", "Choose a future date and time.")
                            }
                        }, now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE), true).show()
                    }, now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH)).show()
                }
            }
            val clearReminderButton = Button(this).apply {
                text = "REMOVE REMINDER"
                setOnClickListener {
                    selectedDueAt = null
                    dueLabel.text = "No reminder selected"
                }
            }
            val form = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(8), dp(4), dp(8), dp(4))
                addView(titleInput, match())
                addView(priorityButton, match())
                addView(dueLabel, match())
                addView(dueButton, match())
                addView(clearReminderButton, match())
            }
            AlertDialog.Builder(this)
                .setTitle("Edit task")
                .setView(form)
                .setPositiveButton("SAVE CHANGES") { _, _ ->
                    val safeTitle = TaskPolicy.normalizeTitle(titleInput.text.toString())
                    if (safeTitle == null) {
                        showInfo("Invalid title", "Enter 1–120 characters without control characters.")
                    } else if (selectedDueAt != null && !TaskReminderPolicy.isFuture(selectedDueAt!!, System.currentTimeMillis())) {
                        showInfo("Invalid reminder", "The reminder time has passed. Choose a future time or remove it.")
                    } else try {
                        if (store.update(item.id, safeTitle, selectedDueAt, selectedPriority)) {
                            TaskReminderScheduler.cancel(this, item.id)
                            if (!item.isCompleted && selectedDueAt != null) {
                                if (TaskReminderScheduler.canPostNotifications(this)) {
                                    TaskReminderScheduler.schedule(this, item.id, safeTitle, selectedDueAt!!)
                                } else {
                                    showInfo("Task updated", "Changes saved locally. Enable notifications to receive its reminder.")
                                }
                            }
                            renderTasks()
                        }
                    } catch (_: Exception) {
                        showInfo("Update failed", "The task could not be updated. Your existing task remains saved.")
                    }
                }
                .setNegativeButton("CANCEL", null)
                .show()
        }
        fun openTaskActions(item: LocalTask) {
            val statusAction = if (item.isCompleted) "REOPEN TASK" else "MARK COMPLETE"
            val actions = arrayOf("EDIT TASK", statusAction, "DELETE TASK")
            AlertDialog.Builder(this)
                .setTitle(item.title)
                .setItems(actions) { _, which ->
                    when (which) {
                        0 -> editTask(item)
                        1 -> {
                            val completed = !item.isCompleted
                            store.setCompleted(item.id, completed)
                            if (completed) {
                                TaskReminderScheduler.cancel(this, item.id)
                            } else {
                                item.dueAt?.takeIf { it > System.currentTimeMillis() }?.let { due ->
                                    if (TaskReminderScheduler.canPostNotifications(this)) {
                                        TaskReminderScheduler.schedule(this, item.id, item.title, due)
                                    }
                                }
                            }
                            renderTasks()
                        }
                        2 -> AlertDialog.Builder(this)
                            .setTitle("Delete this task?")
                            .setMessage("This permanently removes the task from this device.")
                            .setPositiveButton("DELETE") { _, _ ->
                                TaskReminderScheduler.cancel(this, item.id)
                                store.delete(item.id)
                                renderTasks()
                            }
                            .setNegativeButton("CANCEL", null)
                            .show()
                    }
                }
                .setNegativeButton("CANCEL", null)
                .show()
        }
        fun addTaskRows() {
            taskList.removeAllViews()
            val allTasks = store.list()
            val tasks = TaskQueryPolicy.filter(allTasks, search.text.toString(), activeFilter)
            val stats = TaskStatisticsPolicy.summarize(allTasks, System.currentTimeMillis())
            summary.text = "${tasks.size} shown · ${stats.pending} pending · ${stats.completed} completed · ${stats.overdue} overdue · ${stats.highPriority} high priority · local only"
            if (tasks.isEmpty()) {
                taskList.addView(TextView(this).apply {
                    text = if (search.text.isNotBlank()) "No matching tasks." else "No tasks in this filter. Add a task to get started."
                    setTextColor(0xFFB1C6D4.toInt())
                    setPadding(dp(8), dp(20), dp(8), dp(20))
                }, match())
            } else {
                tasks.forEach { item ->
                    val dueText = item.dueAt?.let { due ->
                        val state = if (!item.isCompleted && due < System.currentTimeMillis()) " · OVERDUE" else ""
                        " · " + android.text.format.DateFormat.format("dd MMM, HH:mm", due) + state
                    }.orEmpty()
                    val row = Button(this).apply {
                        text = (if (item.isCompleted) "✓  " else "○  ") + "[${TaskPriority.label(item.priority).uppercase()}] " + item.title + dueText
                        gravity = Gravity.START or Gravity.CENTER_VERTICAL
                        setOnClickListener { openTaskActions(item) }
                    }
                    taskList.addView(row, match())
                }
            }
        }
        renderTasks = { addTaskRows() }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(8), dp(16), dp(4))
            addView(search, match())
            addView(filterButtons, match())
            addView(summary, match())
            addView(listScroll, match())
            addView(Button(this@MainActivity).apply {
                text = "ADD NEW TASK"
                setOnClickListener { showAddTask(store, { renderTasks() }) }
            }, match())
        }
        search.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { renderTasks() }
            override fun afterTextChanged(s: android.text.Editable?) = Unit
        })
        renderTasks()
        AlertDialog.Builder(this)
            .setTitle("ULTRON TASK MANAGER")
            .setView(root)
            .setNegativeButton("CLOSE", null)
            .setOnDismissListener { store.close() }
            .show()
        if (!initialTaskTitle.isNullOrBlank()) {
            showAddTask(store, { renderTasks() }, initialTaskTitle, initialTaskDueAt)
        }
    }

    private fun showAddTask(
        store: TaskStore,
        onSaved: () -> Unit,
        initialTitle: String = "",
        initialDueAt: Long? = null
    ) {
        val input = EditText(this).apply {
            hint = "What needs to be done?"
            setSingleLine(true)
            setText(initialTitle)
            setSelection(text.length)
        }
        var reminderAt: Long? = initialDueAt
        val reminderLabel = TextView(this).apply {
            text = reminderAt?.let { "Reminder preview: " + android.text.format.DateFormat.format("EEE, dd MMM yyyy · HH:mm", it) }
                ?: "No reminder selected"
            setTextColor(0xFFB1C6D4.toInt())
            setPadding(dp(4), dp(8), dp(4), dp(4))
        }
        val reminderButton = Button(this).apply {
            text = "CHOOSE REMINDER DATE & TIME"
            setOnClickListener {
                val now = Calendar.getInstance()
                DatePickerDialog(this@MainActivity, { _, year, month, day ->
                    val selected = Calendar.getInstance().apply {
                        set(Calendar.YEAR, year); set(Calendar.MONTH, month); set(Calendar.DAY_OF_MONTH, day)
                    }
                    TimePickerDialog(this@MainActivity, { _, hour, minute ->
                        selected.set(Calendar.HOUR_OF_DAY, hour); selected.set(Calendar.MINUTE, minute)
                        selected.set(Calendar.SECOND, 0); selected.set(Calendar.MILLISECOND, 0)
                        val timestamp = selected.timeInMillis
                        if (TaskReminderPolicy.isFuture(timestamp, System.currentTimeMillis())) {
                            reminderAt = timestamp
                            reminderLabel.text = "Reminder: " + android.text.format.DateFormat.format("EEE, dd MMM yyyy · HH:mm", timestamp)
                        } else {
                            reminderAt = null
                            reminderLabel.text = "Selected time has passed. Choose a future time."
                        }
                    }, now.get(Calendar.HOUR_OF_DAY), now.get(Calendar.MINUTE), true).show()
                }, now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH)).show()
            }
        }
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(8), dp(4), dp(8), dp(4))
            addView(input, match()); addView(reminderButton, match()); addView(reminderLabel, match())
        }
        AlertDialog.Builder(this).setTitle("Add a task").setView(form)
            .setPositiveButton("SAVE") { _, _ ->
                val title = TaskPolicy.normalizeTitle(input.text.toString())
                if (title == null) showInfo("Invalid task", "Enter 1–120 characters without control characters.")
                else try {
                    if (reminderAt != null && !TaskReminderPolicy.isFuture(reminderAt!!, System.currentTimeMillis())) {
                        showInfo("Invalid reminder", "Choose a future reminder time or remove it.")
                        return@setPositiveButton
                    }
                    val id = store.add(title, reminderAt)
                    val memoryStore = LocalMemoryStore(this)
                    try {
                        memoryStore.recordApprovedCommand(VoiceCommand.CREATE_TASK)
                    } finally {
                        memoryStore.close()
                    }
                    onSaved()
                    val due = reminderAt
                    if (due != null) {
                        if (TaskReminderScheduler.canPostNotifications(this)) {
                            TaskReminderScheduler.schedule(this, id, title, due)
                            showInfo("Task saved", "Reminder scheduled. Android may deliver this inexact alarm a little later than selected.")
                        } else if (Build.VERSION.SDK_INT >= 33) {
                            pendingReminderId = id; pendingReminderTitle = title; pendingReminderAt = due
                            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATION_PERMISSION)
                        } else showInfo("Reminder unavailable", "Task saved without an active reminder because notifications are unavailable.")
                    }
                } catch (_: Exception) { showInfo("Could not save", "The task could not be saved locally. Please try again.") }
            }.setNegativeButton("CANCEL", null).show()
    }

    private fun finishPendingReminderPermission(granted: Boolean) {
        val id = pendingReminderId; val title = pendingReminderTitle; val due = pendingReminderAt
        pendingReminderId = null; pendingReminderTitle = null; pendingReminderAt = null
        if (id == null || title.isNullOrBlank() || due == null) return
        if (granted && due > System.currentTimeMillis()) {
            TaskReminderScheduler.schedule(this, id, title, due)
            showInfo("Reminder enabled", "Notification permission granted. Reminder scheduled using Android's inexact alarm API.")
        } else showInfo("Reminder not enabled", "Task remains saved locally, but notification permission was not granted or the selected time has passed.")
    }

    private fun showAccessibilityControls() {
        val prefs = getSharedPreferences(ScreenAssistAccessibilityService.PREFS, MODE_PRIVATE)
        val allowed = ScreenAssistAccessibilityService.allowedPackages(prefs)
        val input = EditText(this).apply { hint = "Example: com.example.reader"; setSingleLine(true) }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(8), dp(4), dp(8), dp(4))
            addView(TextView(this@MainActivity).apply {
                text = "Screen text is read only when Accessibility is manually enabled, the foreground app is allowlisted, AND Local Text Preview is explicitly enabled. Preview stays in RAM only and is cleared when disabled or the service stops. No screenshots, keystrokes, message sending or cloud upload."
                setTextColor(0xFFB8D7E5.toInt())
            })
            addView(input, match())
            addView(Button(this@MainActivity).apply {
                text = "ENABLE / DISABLE LOCAL TEXT PREVIEW"
                setOnClickListener { toggleScreenPreview(prefs) }
            }, match())
            addView(Button(this@MainActivity).apply {
                text = "VIEW CURRENT LOCAL SCREEN PREVIEW"
                setOnClickListener { showScreenPreview(prefs) }
            }, match())
            addView(Button(this@MainActivity).apply {
                text = "CLEAR LOCAL SCREEN PREVIEW"
                setOnClickListener {
                    ScreenAssistTransientBuffer.clear()
                    showInfo("Preview cleared", "The in-memory screen text has been cleared.")
                }
            }, match())
            addView(Button(this@MainActivity).apply {
                text = "REMOVE ALLOWED APP"
                setOnClickListener {
                    val current = ScreenAssistAccessibilityService.allowedPackages(prefs).sorted()
                    if (current.isEmpty()) showInfo("Allowlist empty", "No app is allowed for screen text parsing.")
                    else AlertDialog.Builder(this@MainActivity).setTitle("Remove app").setItems(current.toTypedArray()) { _, which ->
                        val next = current.toMutableSet(); next.remove(current[which])
                        prefs.edit().putStringSet(ScreenAssistAccessibilityService.KEY_ALLOWED, next).apply()
                        ScreenAssistTransientBuffer.clear()
                        showInfo("App removed", "Screen text parsing is disabled for the selected app.")
                    }.setNegativeButton("CANCEL", null).show()
                }
            }, match())
        }
        AlertDialog.Builder(this).setTitle("Accessibility screen assist")
            .setMessage("Allowed apps: " + if (allowed.isEmpty()) "None" else allowed.sorted().joinToString(", ") +
                "\nLocal Text Preview: " + if (prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)) "ON" else "OFF")
            .setView(content)
            .setPositiveButton("ADD APP") { _, _ ->
                val name = input.text.toString().trim()
                if (!ScreenAssistPolicy.isValidPackage(name) || ScreenAssistPolicy.isSensitivePackage(name)) {
                    showInfo("App not allowed", "Enter a valid non-sensitive app package. Banking, wallet, payment, OTP, password and authenticator apps are blocked.")
                } else {
                    val next = ScreenAssistAccessibilityService.allowedPackages(prefs).toMutableSet()
                    next.add(name)
                    prefs.edit().putStringSet(ScreenAssistAccessibilityService.KEY_ALLOWED, next).apply()
                    showInfo("App added", "$name is allowlisted. Now enable ULTRON Screen Assist in Android Accessibility settings.")
                }
            }
            .setNeutralButton("ACCESSIBILITY SETTINGS") { _, _ ->
                runCatching { startActivity(Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                    .onFailure { showInfo("Settings unavailable", "Open Android Settings and search for Accessibility.") }
            }
            .setNegativeButton("CLOSE", null).show()
    }

    private fun toggleScreenPreview(prefs: android.content.SharedPreferences) {
        val enabled = prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)
        if (enabled) {
            prefs.edit().putBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false).apply()
            ScreenAssistTransientBuffer.clear()
            showInfo("Local preview disabled", "Screen text capture is off and the in-memory preview has been cleared.")
        } else {
            AlertDialog.Builder(this)
                .setTitle("Enable local screen preview?")
                .setMessage("Only the currently visible text of an explicitly allowlisted, non-sensitive app can be held temporarily in this app's RAM. It is not saved to disk or uploaded. Do not allowlist banking, private chats, health, password or identity apps. You can disable this at any time.")
                .setPositiveButton("ENABLE PREVIEW") { _, _ ->
                    if (ScreenAssistAccessibilityService.allowedPackages(prefs).isEmpty()) {
                        showInfo("Add an app first", "The app allowlist is empty. Add a trusted non-sensitive app before enabling preview.")
                    } else {
                        prefs.edit().putBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, true).apply()
                        showInfo("Local preview enabled", "Preview is active only for allowlisted apps while Accessibility is enabled. Open the selected app, then return here to view its latest text.")
                    }
                }
                .setNegativeButton("CANCEL", null)
                .show()
        }
    }

    private fun showScreenPreview(prefs: android.content.SharedPreferences) {
        if (!prefs.getBoolean(ScreenAssistAccessibilityService.KEY_PREVIEW_ENABLED, false)) {
            showInfo("Preview is off", "Enable Local Text Preview first. No screen text is being collected.")
            return
        }
        val snapshot = ScreenAssistTransientBuffer.snapshot()
        if (snapshot == null) {
            showInfo("No preview available", "Open an allowlisted app after enabling preview. The service may need to be enabled in Android Accessibility settings.")
            return
        }
        val body = TextView(this).apply {
            text = "Source: ${snapshot.packageName}\nCaptured: " +
                android.text.format.DateFormat.format("dd MMM yyyy · HH:mm:ss", snapshot.capturedAt) +
                "\n\n" + snapshot.text
            textSize = 14f
            setTextColor(0xFFB8D7E5.toInt())
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }
        AlertDialog.Builder(this)
            .setTitle("Local screen preview")
            .setView(ScrollView(this).apply { addView(body) })
            .setPositiveButton("CLOSE", null)
            .setNeutralButton("CLEAR") { _, _ ->
                ScreenAssistTransientBuffer.clear()
                showInfo("Preview cleared", "The in-memory screen text has been cleared.")
            }
            .show()
    }

    private fun toggleFloatingAssistant() {
        if (android.os.Build.VERSION.SDK_INT >= 23 && !android.provider.Settings.canDrawOverlays(this)) {
            val intent = Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
            runCatching { startActivity(intent) }.onFailure { showInfo("Overlay unavailable", "Enable Display over other apps from Android settings.") }
            return
        }
        val active = getSharedPreferences(FloatingAssistantService.PREFS, MODE_PRIVATE).getBoolean(FloatingAssistantService.KEY_ACTIVE, false)
        if (active) {
            stopService(Intent(this, FloatingAssistantService::class.java))
            getSharedPreferences(FloatingAssistantService.PREFS, MODE_PRIVATE).edit().putBoolean(FloatingAssistantService.KEY_ACTIVE, false).apply()
            showInfo("Floating assistant stopped", "The overlay bubble has been removed.")
        } else {
            runCatching { startService(Intent(this, FloatingAssistantService::class.java)) }
                .onSuccess {
                    getSharedPreferences(FloatingAssistantService.PREFS, MODE_PRIVATE).edit().putBoolean(FloatingAssistantService.KEY_ACTIVE, true).apply()
                    showInfo("Floating assistant started", "A visible ULTRON bubble is active. Tap it to open ULTRON; use the notification/app controls to stop it.")
                }.onFailure { showInfo("Could not start bubble", it.message ?: "Android restricted overlay startup.") }
        }
    }

    private fun showNotificationControls() {
        val prefs = getSharedPreferences(NotificationIntelligence.PREFS, MODE_PRIVATE)
        val allowed = NotificationIntelligence.allowedPackages(prefs)
        val count = prefs.getLong(NotificationIntelligence.KEY_COUNT, 0L)
        val lastPackage = prefs.getString(NotificationIntelligence.KEY_LAST_PACKAGE, "None") ?: "None"
        val summary = buildString {
            append("Captured notification content: NONE\n")
            append("Only event counts for allowlisted apps are stored locally.\n\n")
            append("Allowed packages: ")
            append(if (allowed.isEmpty()) "None" else allowed.sorted().joinToString(", "))
            append("\n\nEvents counted: $count\nLast source: $lastPackage")
        }

        val packageInput = EditText(this).apply {
            hint = "Example: com.whatsapp"
            setSingleLine(true)
        }
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(8), dp(4), dp(8), dp(4))
            addView(packageInput, match())
            addView(Button(this@MainActivity).apply {
                text = "REMOVE ALLOWED APP"
                setOnClickListener {
                    val current = NotificationIntelligence.allowedPackages(prefs).sorted()
                    if (current.isEmpty()) {
                        showInfo("Allowlist empty", "There are no allowed apps to remove.")
                    } else {
                        AlertDialog.Builder(this@MainActivity)
                            .setTitle("Choose app to remove")
                            .setItems(current.toTypedArray()) { _, which ->
                                val updated = current.toMutableSet()
                                updated.remove(current[which])
                                prefs.edit().putStringSet(NotificationIntelligence.KEY_ALLOWED, updated).apply()
                                showInfo("App removed", "The selected app will no longer be counted.")
                            }
                            .setNegativeButton("CANCEL", null)
                            .show()
                    }
                }
            }, match())
            addView(Button(this@MainActivity).apply {
                text = "CLEAR LOCAL COUNTERS"
                setOnClickListener {
                    prefs.edit()
                        .putLong(NotificationIntelligence.KEY_COUNT, 0L)
                        .remove(NotificationIntelligence.KEY_LAST_PACKAGE)
                        .remove(NotificationIntelligence.KEY_LAST_TIMESTAMP)
                        .apply()
                    showInfo("Counters cleared", "Local notification event counters were cleared.")
                }
            }, match())
        }
        val dialog = AlertDialog.Builder(this)
            .setTitle("Notification intelligence")
            .setMessage(summary)
            .setView(controls)
            .setPositiveButton("ADD APP") { _, _ ->
                val packageName = packageInput.text.toString().trim()
                if (!NotificationPackagePolicy.isValid(packageName)) {
                    showInfo("Invalid package", "Enter a valid Android package name, such as com.example.app.")
                } else {
                    val updated = NotificationIntelligence.allowedPackages(prefs).toMutableSet()
                    updated.add(packageName)
                    prefs.edit().putStringSet(NotificationIntelligence.KEY_ALLOWED, updated).apply()
                    showInfo("App added", "$packageName is allowlisted. Enable Notification Access in Android settings to start counting.")
                }
            }
            .setNeutralButton("NOTIFICATION ACCESS") { _, _ ->
                try {
                    startActivity(Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"))
                } catch (_: ActivityNotFoundException) {
                    showInfo("Not available", "Open Android Settings and search for Notification access.")
                }
            }
            .setNegativeButton("CLOSE", null)
            .create()
        dialog.show()
    }

    private fun showDeviceControls() {
        val actions = DeviceSettingCatalog.actions
        AlertDialog.Builder(this)
            .setTitle("Device controls")
            .setMessage("Choose a system settings panel. Android keeps final control of protected device features.")
            .setItems(actions.map { it.title }.toTypedArray()) { _, which ->
                openSystemSettings(actions[which].intentAction, actions[which].title)
            }
            .setNegativeButton("CLOSE", null)
            .show()
    }

    private fun openSystemSettings(action: String, label: String) {
        try {
            startActivity(Intent(action))
        } catch (_: ActivityNotFoundException) {
            showInfo("Not available", "Android did not provide the $label settings screen on this device.")
        } catch (_: SecurityException) {
            showInfo("Access restricted", "Android restricted access to $label settings. Open it manually from system Settings.")
        }
    }

    private fun showCallOptions() {
        AlertDialog.Builder(this)
            .setTitle("Call assistant")
            .setMessage("The call module provides user-initiated dialing and Telecom call UI. Calls are never auto-answered.")
            .setPositiveButton("OPEN DIALER") { _, _ -> showDialDialog(pendingDialNumber.orEmpty()) }
            .setNeutralButton("DEFAULT PHONE ROLE") { _, _ -> requestDialerRole() }
            .setNegativeButton("CLOSE", null)
            .show()
    }

    private fun showDialDialog(initialNumber: String = "") {
        val input = EditText(this).apply {
            hint = "Phone number"
            inputType = android.text.InputType.TYPE_CLASS_PHONE
            setText(initialNumber)
            setSelection(text.length)
        }
        AlertDialog.Builder(this)
            .setTitle("Review number and place a call")
            .setView(input)
            .setPositiveButton("CONTINUE") { _, _ ->
                pendingDialNumber = null
                placeCall(input.text.toString())
            }
            .setNegativeButton("CANCEL") { _, _ -> pendingDialNumber = null }
            .show()
    }

    private fun showInfo(title: String, message: String) {
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("OK", null).show()
    }

    private fun actionButton(text: String, title: String, message: String) = Button(this).apply {
        this.text = text
        setOnClickListener {
            when (title) {
                "Phone role" -> requestDialerRole()
                "App settings" -> openSystemSettings(
                    "android.settings.APPLICATION_DETAILS_SETTINGS",
                    "App settings",
                    Uri.parse("package:$packageName")
                )
                else -> showInfo(title, message)
            }
        }
    }

    private fun openSystemSettings(action: String, label: String, uri: Uri) {
        try {
            startActivity(Intent(action, uri))
        } catch (_: ActivityNotFoundException) {
            showInfo("Not available", "Android did not provide the $label screen.")
        } catch (_: SecurityException) {
            showInfo("Access restricted", "Android restricted access to $label.")
        }
    }

    private fun panel() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(14), dp(14), dp(14), dp(14))
        setBackgroundColor(0xFF122235.toInt())
        isClickable = true
        isFocusable = true
    }

    private fun sectionTitle(value: String) = label(value, 12f, 0xFF8BAFC2.toInt()).apply {
        gravity = Gravity.START
        setPadding(0, dp(18), 0, dp(10))
    }

    private fun label(value: String, size: Float, color: Int = 0xFFE8F7FF.toInt()) =
        TextView(this).apply { text = value; textSize = size; setTextColor(color) }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun match() = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
    )

    private fun requestDialerRole() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val roles = getSystemService(RoleManager::class.java)
            if (!roles.isRoleHeld(RoleManager.ROLE_DIALER)) {
                startActivityForResult(roles.createRequestRoleIntent(RoleManager.ROLE_DIALER), REQUEST_DIALER_ROLE)
            } else showInfo("Phone role", "ULTRON is already the default phone app.")
        } else showInfo("Phone role", "Default dialer role requires Android 10 or later in this build.")
    }

    @Deprecated("Android role selection callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_DIALER_ROLE) refreshStatus()
    }

    private fun refreshStatus() {
        val isDefault = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_DIALER)
        status.text = if (isDefault) {
            "PHONE MODULE: DEFAULT DIALER ENABLED\nDEVICE CONTROLS: SYSTEM SETTINGS SHORTCUTS\nOTHER MODULES: NOT ACTIVE YET"
        } else {
            "PHONE MODULE: OPTIONAL — DEFAULT DIALER NOT ENABLED\nDEVICE CONTROLS: SYSTEM SETTINGS SHORTCUTS\nOTHER MODULES: NOT ACTIVE YET"
        }
    }

    private fun requestCallPermission() {
        if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CALL_PHONE), REQUEST_CALL_PERMISSION)
        } else pendingCallNumber?.let { placeCall(it) }
    }

    @Deprecated("Permission callback for the platform Activity API")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_NOTIFICATION_PERMISSION) {
            finishPendingReminderPermission(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
            return
        }
        if (requestCode == REQUEST_WAKE_PERMISSION) {
            val micGranted = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            val notificationGranted = Build.VERSION.SDK_INT < 33 ||
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            if (micGranted && notificationGranted) startWakeWordService()
            else showInfo("Wake word not started", "Microphone and notification permissions are required. No background listening was started.")
            return
        }
        if (requestCode == REQUEST_CALL_PERMISSION) {
            val requestedNumber = pendingCallNumber
            pendingCallNumber = null
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED && !requestedNumber.isNullOrBlank()) {
                placeCall(requestedNumber)
            } else if (!requestedNumber.isNullOrBlank()) {
                showInfo("Permission not granted", "No call was placed. You can use the system dialer instead.")
            }
        }
    }

    private fun requestWakeWordStart() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            !android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            showInfo("On-device wake word unavailable", "This feature requires Android 12+ with an on-device speech recognition service. ULTRON will not use network recognition.")
            return
        }
        val missing = mutableListOf<String>()
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.POST_NOTIFICATIONS)
        if (missing.isNotEmpty()) {
            requestPermissions(missing.toTypedArray(), REQUEST_WAKE_PERMISSION)
            return
        }
        startWakeWordService()
    }

    private fun startWakeWordService() {
        val intent = Intent(this, WakeWordForegroundService::class.java).setAction(WakeWordForegroundService.ACTION_START)
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
            showInfo("Wake-word listener started", "A persistent microphone notification is active. Say “Hey ULTRON”. When detected, tap the notification to begin a visible push-to-talk session. Stop listening from the app or notification.")
        }.onFailure {
            showInfo("Wake word unavailable", "Android blocked the foreground microphone service. No background listening was started.")
        }
    }

    private fun placeCall(raw: String) {
        val value = raw.trim()
        if (!PhoneNumberPolicy.isValid(value)) {
            showInfo("Invalid number", "Enter a valid phone number using digits and optional +, * or #.")
            return
        }
        if (checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            pendingCallNumber = value
            requestCallPermission()
            return
        }
        try {
            val telecom = getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            telecom.placeCall(Uri.fromParts("tel", value, null), Bundle())
        } catch (_: SecurityException) {
            showInfo("Call unavailable", "Call permission was denied. Use the Android system dialer.")
        } catch (_: Exception) {
            showInfo("Call unavailable", "Could not start the call. Check SIM and phone service.")
        }
    }

    private fun handleDialIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_DIAL) {
            val dialString = intent.data?.schemeSpecificPart.orEmpty()
            if (PhoneNumberPolicy.isValid(dialString)) {
                pendingDialNumber = dialString
                showInfo("Dial request received", "The number is ready for review. Open the Calls module and tap Open Dialer to continue.")
            }
        }
    }

    companion object {
        const val EXTRA_ASSISTANT_COMMAND = "com.ultron.companion.EXTRA_ASSISTANT_COMMAND"
        const val EXTRA_COMMAND_APPROVAL_TOKEN = "com.ultron.companion.EXTRA_COMMAND_APPROVAL_TOKEN"
        const val EXTRA_TASK_TITLE = "com.ultron.companion.EXTRA_TASK_TITLE"
        const val EXTRA_TASK_DUE_AT = "com.ultron.companion.EXTRA_TASK_DUE_AT"
        private const val REQUEST_DIALER_ROLE = 700
        private const val REQUEST_CALL_PERMISSION = 701
        private const val REQUEST_NOTIFICATION_PERMISSION = 702
        private const val REQUEST_WAKE_PERMISSION = 703
        private const val STATE_PENDING_CALL = "pending_call_number"
        private const val STATE_PENDING_DIAL = "pending_dial_number"
        private const val STATE_PENDING_REMINDER_ID = "pending_reminder_id"
        private const val STATE_PENDING_REMINDER_TITLE = "pending_reminder_title"
        private const val STATE_PENDING_REMINDER_AT = "pending_reminder_at"
    }
}
