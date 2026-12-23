---
name: incident-response
description: Mitigate first, diagnose second, review without blame. Use during or after a production outage or degradation.
---

# Incident response

## During

1. **Size it:** who is affected, since when, and what changed just before. Data loss or a security
   breach changes the response, so escalate it at once.
2. **Mitigate first** with the fastest reversible action: roll back, disable the flag, fail over,
   shed load. Do not wait for the root cause.
3. **Save evidence that mitigation destroys.** A restart erases memory state and local logs. If it
   takes seconds, capture logs, a thread or heap dump and the current version first.
4. **One change at a time,** announced beforehand, with the expected effect. Undo it if nothing
   improves.
5. **Coordinate:** one person directs and one communicates, apart from those investigating. Keep a
   timestamped timeline of observations and actions.

Get approval before a destructive or irreversible action in production. Recovery means the
user-facing metric is back to normal, not that the fix was deployed.

## After

Review conditions, not people: what let it happen, reach production and stay undetected. Give each
action an owner and a date, and prefer ones that prevent or detect the whole class. Separate
confirmed cause from hypothesis.
