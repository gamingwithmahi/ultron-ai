# PostgreSQL Backup and Restore Readiness

**Status: NOT YET BACKED UP OR RESTORE-VERIFIED**

This runbook is the required operational gate before ULTRON production schema changes, risky deployments, database replacement, or expiry-related migration.

## Production database currently tracked

- Render resource: `<production-postgres-resource>`
- Resource ID: `<render-resource-id>`
- Engine: PostgreSQL 18, Singapore
- Current plan/status at last account inspection: Free / available
- Render-reported expiry: **2026-12-28 05:37:21 UTC**

Treat the expiry as a hard planning deadline. Re-check the Render dashboard because plan and expiry metadata can change. A portable ULTRON application-data export is **not** a physical PostgreSQL backup and is not a one-click restore. The `pg_dump` procedure below creates a **logical backup**, not a physical base backup or point-in-time-recovery archive.

## Safety rules

1. Do not run restore commands against the production database.
2. Restore only into a newly created, isolated, disposable PostgreSQL database with a verified empty target.
3. Never paste database URLs, passwords, tokens, or connection strings into GitHub, chat, logs, screenshots, or command output.
4. Do not put secrets in shell history. Load connection strings through a secure local secret manager or a hidden prompt.
5. Keep at least one encrypted backup outside the Render database and verify its checksum.
6. A successful `pg_dump` is not a verified backup until a restore test and application-level checks pass.
7. Do not delete, suspend, or repurpose the secondary Render service as part of this procedure.

## 1. Prepare a protected backup location

Run on a trusted computer with PostgreSQL client tools installed. Use a private disk with sufficient free space.

```bash
umask 077
mkdir -p "$HOME/ultron-backups"
cd "$HOME/ultron-backups"
```

Load the Render **external** database connection string into `DATABASE_URL` using a password manager or a hidden prompt. Do not echo it or save it in a script:

```bash
read -rsp "Production database URL: " DATABASE_URL
printf '\n'
export DATABASE_URL
```

Confirm the client tools exist without printing connection details:

```bash
pg_dump --version
pg_restore --version
```

## 2. Create a consistent logical backup

Use a timestamped filename. The custom format supports selective inspection and restore:

```bash
BACKUP_FILE="ultron-postgres-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-acl --file="$BACKUP_FILE" "$DATABASE_URL"
test -s "$BACKUP_FILE"
pg_restore --list "$BACKUP_FILE" >/dev/null
sha256sum "$BACKUP_FILE" | tee "$BACKUP_FILE.sha256"
```

Do not upload the dump to a public repository. Encrypt it before placing it in cloud storage or sharing it with anyone. Keep the checksum separately from the backup.

## 3. Verify a restore in an isolated database

Create a **separate, disposable** PostgreSQL database first. It must not share the production database name or connection string. Load its connection string as `RESTORE_DATABASE_URL` using a secure prompt/password manager.

```bash
read -rsp "Disposable restore database URL: " RESTORE_DATABASE_URL
printf '\n'
export RESTORE_DATABASE_URL
```

Confirm the target identity and that it is the disposable database. Then restore the custom-format archive:

```bash
pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname="$RESTORE_DATABASE_URL" "$BACKUP_FILE"
```

For PostgreSQL 18, `--single-transaction` is supported with custom-format archives; it makes the restore all-or-nothing and implies exit-on-error. Do not combine it with `--create` or parallel `--jobs`. See the [official PostgreSQL 18 pg_restore documentation](https://www.postgresql.org/docs/18/app-pgrestore.html). If the target is not empty, stop. Do not add `--clean` or point this command at production to work around restore errors.

## 4. Verify the restored data and application

Record the source database table list and row counts before backup. After restore, compare them against the restored database. At minimum verify:

- All expected ULTRON application tables and migration-version records exist.
- Approval, task, memory, audit, job, agent-memory, webhook-digest, external-action-claim, WhatsApp opt-in, device metadata, and settings records are present.
- Audit-chain verification passes using ULTRON's supported audit verification path.
- Application migrations report no unexpected pending or failed migration.
- A staging/test instance can connect to the restored database and pass health and smoke tests.
- No external action is executed during verification: Gmail/WhatsApp writes remain approval-gated; money transfer and real trading remain blocked.

Capture the restore date, backup checksum, source and target database identifiers (never credentials), table/count comparison, audit result, test results, and operator sign-off in a private operations record.

## 5. Retention and expiry plan

- Keep at least two independently stored encrypted backup copies.
- Keep the checksum and restore evidence with each backup.
- Schedule a restore drill before **2026-12-28 05:37:21 UTC**.
- Decide on the long-term database plan only after backup and restore verification. Do not assume a Free database can be extended or that a portable app export can replace it.
- Do not perform a production migration until the backup is verified, a rollback plan exists, and the target database is tested.

## Current completion record

| Control | State |
|---|---|
| Database resource metadata checked | Yes |
| Portable application export exists | Yes; explicitly marked non-restorable |
| Logical `pg_dump` created | **No — operator action required** |
| Backup checksum verified | **No** |
| Isolated restore completed | **No** |
| Application-level restore checks passed | **No** |
| Production migration authorized | **No** |

This document records the safe procedure; it does not claim that a backup has already been created or restored.
