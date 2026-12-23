---
name: containerization
description: Small, reproducible, non-root container images. Use when writing or changing a Dockerfile or container runtime setup.
---

# Containerization

- **Multi-stage build:** compile in one stage, copy only artifacts and runtime dependencies into a
  minimal final one.
- **Layer order:** copy the manifest and lockfile, install, then copy source, so code edits keep the
  dependency cache.
- **Ignore file:** exclude version control data, local dependencies, build output and environment
  files from the build context.
- **Pin the base image** by version and digest, and update it on purpose for security fixes.
- **Non-root user,** no added capabilities, read-only filesystem where possible.
- **Secrets** come at run time or through build secret mounts. A build argument, environment
  instruction or deleted file remains readable in the image history.
- **Signals:** use the exec form of the start command so the process receives termination, and
  finish in-flight work.
- **Health:** readiness means it can serve now; liveness means a restart would help. Do not fail
  liveness because a dependency is down.
- Set memory and CPU limits, and log to standard output.

Verify by building without cache, running as in production, checking the user, stopping it and
confirming a clean exit.
