---
name: web-vitals
description: Loading, interactivity and layout stability. Use when a web page is slow or shifting, or when adding heavy assets or scripts.
---

# Web performance

Targets at the 75th percentile of real visits: LCP within 2.5 s, INP within 200 ms, CLS within 0.1.
Field data decides whether there is a problem; lab tools explain it.

## LCP (loading)

Find the LCP element first. Make it discoverable in the initial HTML, never lazy-load it, give it
high fetch priority, and reduce server response time and render-blocking scripts and styles. Size
and compress images for the display.

## INP (responsiveness)

Ship less JavaScript: split by route, load heavy features on demand, and question each third-party
script. Break tasks over 50 ms, yield before non-urgent work, and move heavy computation to a
worker. Show feedback immediately.

## CLS (stability)

Set `width` and `height` or `aspect-ratio` on images and embeds. Reserve space for banners and late
content. Match fallback font metrics. Animate `transform`, not layout properties.

## Verify

Measure a production build before and after with the same throttled device and network, several
runs, and compare medians. Watch the metric in the field afterwards; a lab score is not proof.
