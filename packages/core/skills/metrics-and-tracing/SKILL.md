---
name: metrics-and-tracing
description: Metrics, traces and actionable alerts. Use when instrumenting a service or defining alerts.
---

# Metrics and tracing

- **Measure at the boundary users touch:** request rate, errors and latency per operation. For
  resources add utilization and saturation, such as queue depth or pool waits.
- **Latency is a histogram.** Report p50, p95 and p99. Do not average percentiles across instances.
- **Bound the labels.** Use route templates and status classes, never user identifiers, raw URLs or
  messages; each combination is a stored series.
- **Traces:** propagate the standard context across HTTP calls and queues, and create spans for
  remote calls and expensive work. Put high-cardinality detail here. Sampling must keep errors and
  slow requests.

## Alerts

Page on symptoms users feel, preferably how fast the error budget is burning, not on causes such as
CPU. Every alert has an owner, a threshold with a duration, and a first response. Remove those
nobody acts on.

## Verify

Generate a success, an error and a slow request, and see each in the metric and trace. Trigger a new
alert once to prove that it fires and reaches someone.
