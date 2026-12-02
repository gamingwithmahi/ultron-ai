# Multi-Agent Runtime

## Internal specialist execution
- Research, Coding, and Security agents analyze one operator-supplied goal concurrently through the configured server-side AI provider.
- The Coordinator receives those reports and synthesizes a final operator-facing review.
- A failed specialist is marked unavailable while successful reports are retained; the run is marked partial.
- The run is authenticated, CSRF-protected, and limited to three runs per 15 minutes per rate-limit key.
- Goal input is capped at 1,000 characters; each specialist report is capped at 6,000 characters.
- Results are returned to the authenticated browser and are not persisted as long-term memory.

## Strict execution boundaries
- Specialist agents have no tool interface, shell access, browser access, file mutation capability, or connected-account action executor.
- The Coding Agent may propose code and tests but cannot edit the repository.
- Gmail/WhatsApp sending, Calendar writes, YouTube publishing, permanent deletion, money transfer, and real-money trading remain disabled or approval-gated.
- Approval Center decisions do not unlock execution.
- The endpoint uses the selected AI provider. Gemini is selected by default when GEMINI_API_KEY is configured; otherwise the configured OpenAI provider may be used. Provider keys must remain in the server environment and must never be pasted into chat.
- Each run makes three parallel specialist model calls and one Coordinator model call. Provider usage may incur costs under the configured provider account.

## Verification
- Unit tests cover parallel execution, partial failures, input/output bounds, and fail-closed behavior.
- CI runs syntax checks, tests, and dependency audit on supported Node.js versions.
