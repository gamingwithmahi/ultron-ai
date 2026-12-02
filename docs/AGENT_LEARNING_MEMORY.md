# ULTRON Agent Learning Memory

- Disabled by default using the `agentLearningMemoryEnabled` privacy setting.
- The setting gates both candidate creation and retrieval. Queued jobs re-check the persisted setting before processing.
- Only fully completed runs (three specialists, two independent peer reviews, and Coordinator) may create a candidate.
- Candidate records remain `pending_review`; pending or rejected notes are never retrieved.
- The operator can edit, approve, reject, or permanently delete records in the Agent Memory Review Queue.
- Approval starts a 90-day expiry. Retrieval selects at most three approved, unexpired records for the same authenticated session hash.
- Memory is passed as untrusted reference data and cannot grant tools, override policy, or authorize external actions.
- Credential-like values, email addresses, and phone-like values are conservatively filtered. This does not guarantee detection of every sensitive detail.
- No additional model call is used: the bounded Coordinator report is the review candidate.

Migration 11 creates `ultron_agent_memories`, unique by source run and scoped by `owner_session_hash`. Mutations require authentication and CSRF protection. PostgreSQL is required.

**Limitation:** a model-generated lesson is not automatically factual. Human review remains mandatory; approved memory is advisory context only.
