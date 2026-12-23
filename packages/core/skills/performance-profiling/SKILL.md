---
name: performance-profiling
description: Measure, fix the dominant cost, confirm the gain. Use when something is slow or before optimizing.
---

# Performance profiling

1. **Set the target:** the operation, the metric (a percentile, throughput or memory) and the value
   that is good enough.
2. **Reproduce** with a production build, realistic data and realistic concurrency. Record the
   baseline over several runs and note the variation.
3. **Profile** and find the largest contributor. Check whether time goes to CPU, waiting on I/O,
   locks or garbage collection; a CPU profile does not show waiting.
4. **Fix that one,** in this order: do less work, fewer round trips, better algorithm or data
   structure, concurrency, caching, micro-optimization. A cache needs a key, a bound and an
   invalidation rule.
5. **Measure again** the same way. Keep the change only if the gain exceeds the noise; otherwise
   revert it.

Stop at the target. Report before and after numbers with the environment and method. Where the
metric matters, add a benchmark or budget to the build so a regression is noticed.
