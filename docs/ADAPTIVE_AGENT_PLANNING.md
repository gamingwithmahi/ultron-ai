# ULTRON Adaptive Agent Planning & Analytics

- Plans are deterministic proposals built from bounded goal text and explicit domain/risk rules.
- The planner selects relevant specialist roles, dependencies, acceptance criteria, and operator approval checkpoints.
- High-risk communication and financial goals receive explicit approval-boundary steps. Money transfer and real trading remain disabled.
- Private 30-day aggregate job outcomes are scoped to the authenticated operator session. Raw task text and model outputs are not returned by analytics.
- With at least three terminal runs and a completion ratio below 70%, the planner adds a recovery-validation stage. This is a transparent heuristic, not model training or proof of quality.
- The UI displays completion rate, duration, review failures, and a plain-language planning signal.
- Plans never execute tools, code, transactions, or external writes. Approval does not unlock execution.
- No extra AI provider call is made for planning or analytics.
