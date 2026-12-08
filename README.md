# web-animation-performance

An [Agent Skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) that lets **cheap, fast models build web animations at a level close to expensive flagship models**: 60 fps, no layout shift, no hidden LCP, a reduced-motion path. It gives the model a working method, reference recipes and a linter that catches the usual mistakes, so a small model doesn't have to know everything on its own.

## At a glance

The same three animation tasks, graded against the same 34 objective checks (one run per setup):

| Setup | Model | Checks passed | Tokens per task | ≈ Cost per task¹ | Compared with Opus without the skill |
|---|---|---|---|---|---|
| **Haiku + skill** | Claude Haiku 5.5 + skill v2 | **34/34** | ~80k | **~$0.008** | **~50× cheaper, 2 more checks passed** |
| Haiku, no skill | Claude Haiku 5.5 | 25/34 | ~53k | ~$0.005 | ~75× cheaper, 7 fewer checks |
| Opus, no skill | Claude Opus 5.5 | 32/34 | ~101k | ~$0.40 | baseline |
| Opus + skill | Claude Opus 5.5 + skill v1 | 34/34 | ~144k | ~$0.57 | 1.4× the cost, 2 more checks passed |

**Profit per task:** running the task on Haiku with the skill instead of Opus without it saves about **$0.39 per task (~98%)**, with as many or more checks passed on these tasks. On 1,000 animation tasks that is roughly $400 instead of $8. Opus still writes more elaborate solutions (see [What the numbers mean](#what-the-numbers-mean)); the skill closes the gap on performance and accessibility, not on overall craft.

¹ Estimate at Anthropic API list prices: tokens per task × input price (Claude Opus 5.5: $4 per million tokens, Claude Haiku 5.5: $0.10). Agent runs are mostly input tokens; output costs 5× more and cache reads much less, which shifts the absolute numbers, but the two models' prices differ by the same factor of 40 for input and output, so the ratios hold. Subscription plans don't bill per token, but a cheaper model uses up the plan's limits correspondingly slower.

## Why

Models know that `transform` and `opacity` are cheap. In practice they still animate `height` for accordions, measure the page inside scroll handlers, put `will-change` on everything, fade the hero headline in from `opacity: 0` (delaying LCP) and forget `prefers-reduced-motion`. The knowledge is there; the method and the checking are not. This skill supplies both.

## What it does

When a task involves motion on a web page, the agent follows a ten-step workflow from [`SKILL.md`](web-animation-performance/SKILL.md):

1. **Motion plan.** List every moving element, property, trigger and duration, both directions (enter and exit), and the reduced-motion behaviour.
2. **Classify every property** by the rendering stage it reruns (composite, paint, layout) and swap expensive ones for cheap equivalents: `translate` instead of `top`, `scale` or FLIP instead of `width`/`height`, a pseudo-element's `opacity` instead of an animated `box-shadow`.
3. **Keep DOM reads apart from writes** to avoid layout thrashing.
4. **Make scroll and pointer handlers cheap:** IntersectionObserver, CSS scroll-driven animations, passive listeners.
5. **Promote layers deliberately** (`will-change` only around the animation).
6. **Never shift the layout:** final layout from the first paint, `visibility` instead of `opacity` for geometry changes, and the LCP element never starts hidden.
7. **Build complex sequences as one timeline** measured from the DOM, rebuilt on resize, skippable by any input, or as plain CSS when nothing needs scrubbing.
8. **Respect reduced motion and weak devices.**
9. **Use each library's fast path** (CSS, Web Animations API, GSAP, Motion for React, View Transitions).
10. **Verify and report a motion budget:** a short list of what animates, at what rendering cost, what is measured and when, and what reduced motion shows.

Supporting material is loaded only when needed:

| File | Contents |
|---|---|
| [`references/property-costs.md`](web-animation-performance/references/property-costs.md) | Rendering stage of each CSS property, compositor vs main thread, DOM reads that force layout, CLS rules, containment |
| [`references/recipes.md`](web-animation-performance/references/recipes.md) | FLIP, expand/collapse (with trade-offs), reveal on scroll, scroll-driven effects, parallax, pointer-follow, a page-load hero sequence, pausing off-screen loops, central reduced motion |
| [`references/libraries.md`](web-animation-performance/references/libraries.md) | Fast paths and traps for CSS, WAAPI, GSAP, Motion for React and the View Transitions API |
| [`scripts/lint-animations.mjs`](web-animation-performance/scripts/lint-animations.mjs) | A dependency-free linter for animation performance problems (below) |

## The linter

The bundled linter works on its own, with or without an AI agent:

```bash
node web-animation-performance/scripts/lint-animations.mjs src/            # human-readable report
node web-animation-performance/scripts/lint-animations.mjs src/ --json     # machine-readable
node web-animation-performance/scripts/lint-animations.mjs src/ --strict   # warnings fail too (for CI)
```

It scans CSS (and preprocessors), JS/TS/JSX, Vue, Svelte, Astro and HTML. Node 18+, no dependencies.

| Severity | Finds |
|---|---|
| error | layout properties in `transition`, `@keyframes`, GSAP/Motion/WAAPI/anime calls and JSX `animate={{…}}`; layout reads mixed with layout-changing writes in loops (layout thrashing) or read after a write in frame callbacks; layout properties written per frame |
| warning | `transition: all`; measurements in scroll/pointer handlers; non-passive touch/wheel listeners; `will-change` on `*`, in `:hover` or on layout properties; `setInterval` animations; animated `background-position`; no `prefers-reduced-motion` anywhere |
| info | expensive paint animations (`filter`, `box-shadow`); many `will-change` declarations |

It is regex-based: fast and dependency-free, but a smoke detector rather than a proof. A justified line can carry an `animation-lint-ignore` comment with the reason. Exit code 1 on errors.

## Install

**Claude Code:** copy the skill folder into your skills directory, for all projects or one project:

```bash
cp -R web-animation-performance ~/.claude/skills/                 # all projects
cp -R web-animation-performance /path/to/project/.claude/skills/  # one project
```

**Claude apps (claude.ai, desktop):** upload [`dist/web-animation-performance.skill`](dist/web-animation-performance.skill) in the skills section of your settings.

The skill triggers on its own whenever a task involves animation, transitions, scroll effects or jank; you don't need to mention it.

## Results

Three realistic tasks, each run once with the skill and once without, then checked against objective assertions (34 in total). The test cases are in [`web-animation-performance/evals/`](web-animation-performance/evals), in the format `claude plugin eval` reads.

| Task | What it tests |
|---|---|
| `fix-janky-landing-scroll` | Fix a landing page that stutters on scroll: shrinking header, progress bar, parallax, reveal-on-scroll cards, swipeable slider |
| `build-hero-intro-sequence` | Build a page-load hero intro (headline word by word, screenshot, cards, a cursor clicking the CTA) without hurting LCP or CLS |
| `smooth-react-accordion` | Fix a React accordion built on the `max-height: 1000px` hack, on a long page, without an animation library |

### What the numbers mean

- **The weaker the model, the more the skill adds.** Opus already applies most of these rules (32/34 without the skill); Haiku does not (25/34). With the skill both pass every check.
- **Haiku with the skill avoided both mistakes Opus made without it:** animating `height` on every frame in the accordion, and fading the hero headline in from `opacity: 0`.
- **Haiku is 40× cheaper per token than Opus,** so even with the skill's extra reading (+50% tokens) a task costs about a fiftieth.
- **The checks measure performance and accessibility rules, not overall craft.** Opus produces more elaborate solutions. In the accordion, Opus with the skill animates both directions with FLIP transforms; Haiku with the skill picks the simplest correct option: the height snaps and only the content animates.
- **Small sample:** one run per setup and three tasks; treat the numbers as indicative.
- **Same scale for every row:** the Opus runs come from iteration 1 and were regraded with the 34 checks of iteration 2 ([`results/iteration-1-opus-skill-v1/regraded-34-checks/`](results/iteration-1-opus-skill-v1/regraded-34-checks)); that folder's `benchmark.md` shows the original 31-check grading.

Details, including every check with its evidence, are in [`results/`](results). Each `review.html` there is a standalone page (download and open it in a browser) with the outputs of every run side by side, the grades and a benchmark tab.

### Other vendors: OpenAI Codex

Skills are an open format, so the same test runs in other agents. A trial on the accordion task with OpenAI Codex CLI 0.169.0 (model `gpt-6.1-sol`, high reasoning):

| Setup | Checks passed (accordion, 9) | New tokens² | Time |
|---|---|---|---|
| Codex + skill | 9/9 | ~39k | 3 min 46 s |
| Codex, no skill | 7/9 | ~23k | 2 min 48 s |

Without the skill Codex makes the same mistake as the Claude models: it animates `height` on every frame and doesn't mention the cost. With the skill it animates only transforms in both directions, runs the linter and reports a motion budget. Outputs and grades are in [`results/codex-trial-accordion/`](results/codex-trial-accordion).

² Uncached input plus output. Codex also re-read about 331k cached input tokens with the skill (71k without), which are billed at a fraction of the normal rate.

### How the skill was developed

1. Drafted from the failure modes above and from a real project (a hero section built in front of the visitor, scrubbable with a version slider).
2. **Iteration 1** on Opus, with and without the skill. Grading by script with manual review of ambiguous checks. Findings: the linter flagged read-before-write in frame callbacks (the recommended pattern), so that rule was fixed. Most checks passed in both configurations, so they did not discriminate.
3. A **Haiku trial** showed a gap Opus had hidden: following the accordion recipe literally, Haiku animated opening but not closing.
4. **Iteration 2:** added the enter/exit rule and an exit animation to the recipe, the LCP rule, the plain-CSS option for one-way sequences, a light path for small effects, and three more discriminating checks. Rerun on Haiku: closing animated, 34/34.

## Repository layout

```
web-animation-performance/        the skill (what gets installed)
├── SKILL.md                      workflow and rules
├── references/                   loaded on demand
├── scripts/lint-animations.mjs   the linter
└── evals/                        test cases (not part of the package)
dist/web-animation-performance.skill   packaged skill for upload
results/                          benchmarks and review pages per iteration
```

To rerun the tests with Claude Code (2.1.269 or later), from the skill folder: `claude plugin eval . --allow-tools Write,Edit,Bash --scaffold`. These are real, billed model runs.

## Limitations

- The linter is heuristic: it can miss indirect cases (a measurement hidden behind a helper function) and occasionally flag a justified line.
- Runtime behaviour still needs a browser: a DevTools Performance trace with CPU throttling, Layout Shift Regions and a real phone. The skill asks the agent to say which of these it could not run.
- Browser support for newer features (scroll-driven animations, View Transitions, `interpolate-size`) changes quickly; the skill always feature-detects them, but check current support before relying on them.
