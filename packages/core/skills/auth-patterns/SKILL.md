---
name: auth-patterns
description: Server-side authentication and authorization. Use when touching login, sessions, tokens, permissions or access to user-owned data.
---

# Authentication and authorization

Authentication establishes who is calling; authorization decides what they may do. Check both on the
server for every request, whatever the interface hides.

- **Authorize the object, not just the route.** Scope the query to the caller, or check ownership
  after loading. A valid session plus someone else's identifier must fail.
- **Deny by default.** A new endpoint without an explicit rule is closed.
- **Sessions and tokens:** short lifetime, expiry and revocation on logout, password change and
  suspected compromise. Issue a new session identifier at sign-in.
- **Browser sessions:** `HttpOnly`, `Secure` and `SameSite` cookies, plus request-forgery protection
  for state changes. Do not keep session tokens in local storage.
- **Token validation:** verify signature, issuer, audience, expiry and an expected algorithm.
- **Passwords:** a maintained library with a memory-hard hash. Never write the primitive.
- Limit attempts on sign-in and recovery, and answer the same way whether or not the account exists.

Test at least: no session, expired session, wrong role, and another user's object.
