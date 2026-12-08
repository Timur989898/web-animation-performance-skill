# web-animation-performance

An [Agent Skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) for **cutting the cost of web animation work: it lets cheap, fast models build animations at the level of a flagship model** for a small fraction of the price. 60 fps, no layout shift, no hidden LCP, a reduced-motion path.

**Who it's for:** teams that want to run animation work on cheap models such as Claude Haiku or OpenAI GPT-6 Luna to save money. It gives a small model a working method, reference recipes and a linter that catches the usual mistakes, so the model doesn't have to know everything on its own. It is not meant as a general add-on for flagship models: they already get most of this right without it, and the skill would mostly add tokens there.

## At a glance

The same three animation tasks, graded against the same 34 objective checks (one run per setup). Claude Opus without the skill is the baseline: the quality you would otherwise pay a flagship model for.

⚪ baseline · 🟢 as good as the baseline or better · 🔴 below the baseline

| Setup | Model | Checks passed | ≈ Cost per task¹ | Compared with the baseline |
|---|---|---|---|---|
| ⚪ Baseline | Claude Opus 5.5, no skill | ⚪ 32/34 | ~$0.40 | — |
| **Haiku + skill** | Claude Haiku 5.5 | 🟢 **34/34** | 🟢 **~$0.008** | **~50× cheaper, 2 more checks passed** |
| Haiku, no skill | Claude Haiku 5.5 | 🔴 25/34 | ~$0.005 | ~75× cheaper, 7 fewer checks |
| **Luna + skill** | OpenAI GPT-6 Luna | 🟢 **33/34** | 🟢 **~$0.021** | **~19× cheaper, 1 more check passed** |
| Luna, no skill | OpenAI GPT-6 Luna | 🔴 23/34 | ~$0.008 | ~50× cheaper, 9 fewer checks |

**What you save:** with the skill, Haiku costs about **$0.39 less per task (~98%)** than the baseline and Luna about **$0.38 less (~95%)**, while passing as many checks or more. For 1,000 animation tasks that is roughly **$8 (Haiku) or $21 (Luna) instead of $400**. Without the skill the cheap models are just as cheap, but they miss a quarter to a third of the checks.

¹ Estimate at API list prices: tokens per task, as each agent reported them (Claude Code, OpenAI Codex CLI), × the input price per million tokens: Claude Opus 5.5 $4, Claude Haiku 5.5 $0.10, GPT-6 Luna $0.10. Output costs more and re-read (cached) context less, so absolute numbers are approximate. For Luna, pricing the logged token breakdown exactly gives about $0.009 per task with the skill and $0.005 without. Subscription plans don't bill per token, but cheaper models use up a plan's limits correspondingly slower.

## Why

Small models know that `transform` and `opacity` are cheap. In practice they still animate `height` for accordions, measure the page inside scroll handlers, put `will-change` on everything, fade the hero headline in from `opacity: 0` (delaying LCP) and forget `prefers-reduced-motion`. The knowledge is there; the method and the checking are not. This skill supplies both.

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

**OpenAI Codex CLI and other agents:** point the agent at the skill in the prompt, for example "read `<path>/web-animation-performance/SKILL.md` and follow it". That is how the GPT-6 Luna results above were produced.

In Claude Code the skill triggers on its own whenever a task involves animation, transitions, scroll effects or jank; you don't need to mention it.

## Results

Three realistic tasks, each run once with the skill and once without, then checked against objective assertions (34 in total). The test cases are in [`web-animation-performance/evals/`](web-animation-performance/evals), in the format `claude plugin eval` reads.

| Task | What it tests |
|---|---|
| `fix-janky-landing-scroll` | Fix a landing page that stutters on scroll: shrinking header, progress bar, parallax, reveal-on-scroll cards, swipeable slider |
| `build-hero-intro-sequence` | Build a page-load hero intro (headline word by word, screenshot, cards, a cursor clicking the CTA) without hurting LCP or CLS |
| `smooth-react-accordion` | Fix a React accordion built on the `max-height: 1000px` hack, on a long page, without an animation library |

Checks per task and model:

| Task (checks) | Haiku + skill | Haiku, no skill | Luna + skill | Luna, no skill |
|---|---|---|---|---|
| Landing page (14) | 🟢 14/14 | 🔴 8/14 | 🟢 13/14 | 🔴 7/14 |
| Hero intro (11) | 🟢 11/11 | 🔴 10/11 | 🟢 11/11 | 🔴 9/11 |
| Accordion (9) | 🟢 9/9 | 🔴 7/9 | 🟢 9/9 | 🔴 7/9 |
| **Total (34)** | 🟢 **34/34** | 🔴 **25/34** | 🟢 **33/34** | 🔴 **23/34** |

### What the numbers mean

- **The skill closes the gap for both cheap models:** Haiku goes from 25 to 34 checks out of 34, GPT-6 Luna from 23 to 33.
- **Without the skill both make the same mistakes:** the header animates `height` and `padding`, the button hover changes `padding`, the cards stay invisible if JavaScript fails, nothing handles reduced motion, and the accordion animates its height on every frame. Luna also keeps the `background-position` parallax and lets nobody skip the intro.
- **The one miss with the skill:** Luna hid the landing page's cards with `opacity: 0` without a JavaScript gate, which the skill forbids.
- **The skill costs extra tokens:** about +50% on Haiku and about 2.5× on Luna, counting re-read context. A task still costs a small fraction of the baseline.
- **The checks measure performance and accessibility rules, not visual design.** The cheap models with the skill pick simple, correct solutions; for elaborate custom motion, review the result.
- **Small sample:** one run per setup and three tasks; treat the numbers as indicative.

Details are in [`results/`](results): [`haiku/`](results/haiku) and [`luna/`](results/luna) each hold the benchmark and a standalone `review.html` (download and open it in a browser) with every run's outputs side by side, the grades with evidence and a benchmark tab; [`opus-baseline/`](results/opus-baseline) holds the baseline's outputs and grades.

### How the skill was developed

1. Drafted from the failure modes above and from a real project (a hero section built in front of the visitor, scrubbable with a version slider).
2. A first round of tests with and without the skill fixed a linter false positive (read-before-write in frame callbacks, which is the recommended pattern) and showed that the gains are largest on cheap models, so the work focused on them.
3. A Haiku trial found a gap: following the accordion recipe literally, Haiku animated opening but not closing.
4. Iteration 2 added the enter/exit rule and an exit animation to the recipe, the LCP rule, the plain-CSS option for one-way sequences, a light path for small effects, and three more discriminating checks. Haiku with the skill: 34/34.
5. A cross-vendor run on OpenAI GPT-6 Luna in Codex CLI: 33/34 with the skill, 23/34 without.

## Repository layout

```
web-animation-performance/        the skill (what gets installed)
├── SKILL.md                      workflow and rules
├── references/                   loaded on demand
├── scripts/lint-animations.mjs   the linter
└── evals/                        test cases (not part of the package)
dist/web-animation-performance.skill   packaged skill for upload
results/                          haiku/, luna/, opus-baseline/
```

To rerun the tests with Claude Code (2.1.269 or later), from the skill folder: `claude plugin eval . --allow-tools Write,Edit,Bash --scaffold`. These are real, billed model runs.

## Limitations

- The linter is heuristic: it can miss indirect cases (a measurement hidden behind a helper function) and occasionally flag a justified line.
- Runtime behaviour still needs a browser: a DevTools Performance trace with CPU throttling, Layout Shift Regions and a real phone. The skill asks the agent to say which of these it could not run.
- Browser support for newer features (scroll-driven animations, View Transitions, `interpolate-size`) changes quickly; the skill always feature-detects them, but check current support before relying on them.
