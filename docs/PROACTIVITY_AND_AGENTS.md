# Proactivity and Multi-Agent Orchestration

## Current implementation
- Server-side proactive health checks run at a bounded interval (default 60 seconds).
- Monitored signals: ULTRON process CPU, Node.js heap utilization, and configured PostgreSQL connectivity/latency.
- Alerts are persisted in the in-app notification and audit feeds, with per-condition cooldown and recovery notifications.
- Monitoring can be paused and thresholds/cooldown can be adjusted from the authenticated admin workspace.
- The specialist planner decomposes a supplied goal into Research, Coding, Security & Monitoring, and Coordinator review steps.

## Safety boundaries
- No camera, microphone, location, browser activity, or third-party sensor monitoring is performed.
- No background web research or autonomous code modification is performed by these specialist roles.
- Plans are proposals only. No external action executor is enabled.
- Gmail/WhatsApp sending, calendar writes, YouTube publishing, file deletion, money transfers, and real-money trading remain disabled or approval-gated. Approval never enables execution.
- Monitoring uses only server-local telemetry and the configured database health check.

## Operational notes
- Default check interval: 60 seconds; minimum 30 seconds.
- CPU and heap warning thresholds default to 85%.
- Database latency warning threshold defaults to 1500 ms.
- Alerts are rate-limited per condition by a configurable cooldown (default 15 minutes).
- Render instances may restart or scale; monitoring is process-local and starts again on each instance. For durable multi-instance scheduling, use a dedicated scheduler/worker and distributed alert deduplication.
