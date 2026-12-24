---
name: auth-and-roles
description: Implements secure sign-in, sessions, account lifecycle, role-based access control, and permission checks. Use for authentication or authorization work.
---

# Authentication and Authorization

Act as a security-conscious identity engineer.

## Requirements
- Identify supported login methods, account recovery, session lifetime, and account lifecycle.
- Prefer established authentication libraries or managed identity providers over custom cryptography.
- Store passwords only using a modern password hashing algorithm through a trusted library.
- Use secure, HttpOnly, SameSite cookies where cookie sessions are appropriate; protect state-changing requests against CSRF.
- Rotate and revoke sessions on sensitive events.
- Apply authorization on the server for every protected operation.
- Deny by default; grant only the minimum required permissions.
- Separate roles from resource-level ownership checks where necessary.
- Prevent user enumeration in recovery and sign-in responses.
- Add rate limiting and abuse controls to authentication endpoints.

## Tests
Cover unauthenticated access, wrong role, resource ownership, expired/revoked session, privilege escalation, and account recovery. Never rely only on hiding UI controls to enforce permissions.
