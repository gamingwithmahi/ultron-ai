# ULTRON application data export

The authenticated `GET /api/export` endpoint is an operator-controlled data export. It is available only when **Personal data export** is enabled in Privacy Controls.

## PostgreSQL mode

The export reads one PostgreSQL `REPEATABLE READ READ ONLY` snapshot and includes the authoritative application records for approvals, tasks, memories, audit events, background jobs, approval SLA events, reviewed agent memories, verified webhook digests, external-action replay claims, WhatsApp opt-in evidence, Google connection metadata, paired-device metadata, and applied schema migrations. It also includes the non-credential application settings stored in `ultron_state`.

The export deliberately excludes administrator password material, active login sessions, OAuth state, encrypted Google access/refresh tokens, pending device-pairing challenges, raw idempotency keys, and device public-key material. Google integrations must be re-authorized after moving or restoring an installation.

## Local JSON mode

When PostgreSQL is not configured, the endpoint exports the local application state available to that process. It cannot include PostgreSQL-only records.

## Important limitation

This is a portable application-data export, **not** a physical PostgreSQL backup, point-in-time recovery snapshot, or one-click restore package. The export declares `restorable: false` so it cannot be mistaken for a tested recovery artifact. A separate backup-and-restore procedure must be designed and restore-tested before database migrations or destructive operations.
