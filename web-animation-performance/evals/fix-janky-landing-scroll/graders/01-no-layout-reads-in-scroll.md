---
type: llm
focus: trace
weight: 1
---

landing.js does not read layout (getBoundingClientRect, offset/client/scroll sizes, getComputedStyle) inside the scroll handler or in code it runs on every scroll event
