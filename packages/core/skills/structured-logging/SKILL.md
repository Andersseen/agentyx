---
name: structured-logging
description: Queryable logs with correlation context and no sensitive data. Use when adding or changing logging.
---

# Structured logging

- **Events with fields:** a constant message or event name plus key-value data, not values
  interpolated into prose. Reuse field names already in the codebase, with units in the name
  (`duration_ms`).
- **Correlation:** attach a request or trace identifier in the logging context and carry it through
  queues and background jobs.
- **Levels:** error when someone must act, warn when degraded but handled, info for significant
  state changes, debug for development. An expected client mistake is not an error.
- **Log an error once,** where it is handled, with its cause and stack. Logging and rethrowing at
  every layer multiplies one failure.
- **Record decisions:** input identifiers, chosen branch, outcome. Not every function entry.
- **Never log** credentials, tokens, session identifiers, personal or payment data, or whole request
  bodies. Redact centrally, not at each call.
- **Volume:** no per-item logs in hot loops; sample or summarize. Encode untrusted text so it cannot
  forge lines.

Trigger one success and one failure, then find both by identifier in the real output.
