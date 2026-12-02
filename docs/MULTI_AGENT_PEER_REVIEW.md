# Multi-Agent Peer Review and Quality Gate

- Three specialist agents run concurrently: Research, Coding, and Security.
- Two independent peer reviews follow: Research reviews the Coding report for requirements fit and unsupported assumptions; Security reviews the Coding report for security, privacy, abuse cases, failure modes, and approval-boundary violations.
- The Coordinator receives all specialist reports and reviews, must surface disagreements, and must distinguish assumptions from verified observations.
- A missing Coding report skips both reviews. Reviewer or coordinator failure preserves available reports and marks the run partial.
- A normal run makes six provider calls (three specialists, two peer reviewers, one coordinator). Partial runs may make fewer. Provider usage can incur charges.
- Reports are advisory, not proof of correctness. Agents have no tools, shell, browser, repository mutation, account access, or external action executors.
- Sensitive actions remain blocked; approval does not unlock execution. Durable PostgreSQL queue, owner-session scoping, idempotency, and single-attempt billing protection remain unchanged.
