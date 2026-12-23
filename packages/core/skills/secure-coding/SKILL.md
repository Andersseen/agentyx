---
name: secure-coding
description: Input validation, output encoding and least privilege. Use when handling untrusted input, queries, commands, paths or rendered output.
---

# Secure coding

Treat input crossing a trust boundary as hostile, including input from your own other services,
files, headers and stored data.

- **Validate at the boundary:** structure, type, range and length. Allow-list what is valid.
- **Never concatenate** input into SQL, shell commands, templates or paths. Use parameterized
  queries and argument arrays without a shell.
- **Paths:** resolve, then check that the result is still inside the intended directory, including
  through links.
- **Outbound requests** to user-supplied URLs: allow-list hosts and block internal addresses, also
  after redirects.
- **Encode at output** for the destination: HTML body, attribute, URL and SQL all differ. Avoid
  raw-HTML escape hatches.
- **Deserialize** untrusted data only into plain validated structures.
- **Least privilege** for every process, token and database role, scoped per environment.
- **Fail closed:** an exception must not fall through to permitted access. Return a generic error
  and log the detail without secrets.

Add a test with hostile input for each boundary you touched and see it refused.
