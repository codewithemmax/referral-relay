# Referral Relay

> **Demo with invented hospitals and data. Not for real emergencies.**

Referral Relay is an entry for the
[Open Agentic Web Challenge](https://github.com/cognizant-ai-labs/agentic-web). A
front-desk nurse at a small Lagos clinic needs a hospital bed for a patient within 30
minutes. Instead of phoning hospitals one by one, the clinic's agent asks several at once,
then holds blood and checks insurance cover once a hospital accepts. Every request goes
through a consent card. The patient's identity stays at the clinic until one hospital is
confirmed. Every reply shows up live on a "departure board for beds".

The repo holds six open agentic websites. Each one has its own `agent-manifest.json`,
its own network and its own origin:

| Site | Folder | Role | Local URL |
|---|---|---|---|
| Referral Relay, Ajegunle Community Clinic | `sites/referral-relay/` | The clinic (main entry) | http://127.0.0.1:8080/ |
| Ikoyi Teaching Hospital | `sites/ikoyi-teaching/` | Hospital A | http://localhost:8081/ |
| Mainland General Hospital | `sites/mainland-general/` | Hospital B | http://localhost:8082/ |
| Lekki Specialist Clinic | `sites/lekki-specialist/` | Hospital C | http://localhost:8083/ |
| Lagos Blood Service | `sites/lagos-blood/` | Blood bank | http://localhost:8084/ |
| Harbour Health Cover | `sites/harbour-health/` | Insurer | http://localhost:8085/ |

**Why six origins and not six folders on one site.** The challenge's runtime shows the
visitor a consent card only when a partner is on another origin. Pages on one origin also
share saved keys. So in production each site is its own Cloudflare Pages project. Locally,
the clinic has `127.0.0.1` to itself, since that is where a visitor saves a key: the
runtime mirrors local keys into a cookie per host name.

Build status: Phase 7. All six sites work on this computer: the clinic's agent asks the
partners through their own networks, in demo mode or with your own key. The demo extras
are in: the walkthrough, the Judge view, the five demo states, the agent card, the
network directory, and traces and cost in the ledger.

## What you need

- [bun](https://bun.sh) 1.4 or newer, for everything you run yourself.
- **Node.js 22 or newer.** The challenge's own scripts need it, and we run them unchanged:
  `build_network.mjs`, `serve_site.mjs` (the dev server), `check_partner.mjs`, the
  skill's tests (`node --test`) and `conformance/check_site.mjs`. bun calls Node for
  these; you never run npm.
- git.
- Chrome or Chromium, only for `check_site.mjs`'s page check.

The project has no npm dependencies, no framework and no Docker.

## Run it

```bash
bun run setup
```

This fetches the challenge repo at the commit pinned in `agentic-web.lock` into
`vendor/agentic-web/`, which is not committed. The sites use its runtime, templates and
scripts from there unchanged.

```bash
bun run dev
```

This serves all six sites with the skill's server, which sends the CORS headers that
partner sites need, and demo mode's scripted model on `http://127.0.0.1:8090/v1`. To
serve only some of them, name them:

```bash
bun run dev referral-relay ikoyi-teaching
```

Open http://127.0.0.1:8080/, choose **Ask the desk** on case RR-0412 and try "Ask the
hospitals for a bed for case RR-0412." Each request shows a consent card. Each hold
opens the partner's own window, where you play its bed manager or duty officer. The board
switches to **Live run** and fills from the replies.

## Demo mode and your own key

With no key, the chat runs in demo mode: the runtime sends each agent's model request to a
short script (`sites/referral-relay/functions/_lib/demo-script.js`), served by
`bun run dev` here and by the clinic's Pages Function once deployed. The script calls the
networks' real tools, so the cards, the privacy guard, the partners' windows and the
ledger all run for real. After 10 messages in one chat it asks, in the chat, for a key.

To use a real model, open **Privacy, AI key and model** and then **Open AI model
settings**: paste a key for Otari or OpenRouter, or give any OpenAI-compatible provider
URL, model and key. The key goes from your browser straight to that provider. It never
reaches demo mode's script or any other server of ours, and it is never logged.

## The clinic's network

`sites/referral-relay/referral_relay.hocon` names the partners by URL. Rebuild it after a
change:

```bash
bun run network
```

That writes the partners' `localhost` URLs. `bun run deploy` runs the live build for you:

```bash
bun run network --live
```

which writes their `pages.dev` URLs and points demo mode at the clinic's own Pages
Function.

What stays at the clinic:

- The agent never sees her name, phone or cover number: its case tool masks them.
- The clinic's guard reads every request to a partner before its card shows. A request
  with a name, phone number, address, email or cover number, or over 140 characters,
  never leaves: the agent is told it was declined, and the ledger shows it struck
  through, masked.
- Every reply is read as data. One that reads like orders to the agent, such as
  Mainland General's planted desk notice, is quarantined in the ledger.
- No answer in 120 seconds is shown as a connection problem, not a refusal.
- At handover, the hospital's own handover window opens. You type her name and family
  phone there, on the hospital's site, and the clinic records only the hospital's
  reference.

## Demo extras

- **Walkthrough and Judge view.** The walkthrough bar runs six steps across the clinic's
  screens. **Judge view** in the menu shows Hospital A's side of the same case; Hospital
  A's own window shows a Judge view banner too.
- **Demo states.** The board's state menu switches between Bed held, All declined,
  Hospital timeout, Blocked request, Injection blocked and Live run. Live run is the case
  as the assistant really ran it in this browser.
- **Network directory.** Each partner's status and action count are read live, from
  this browser, from its published `agent-manifest.json`. **List your site** reads a
  manifest the same way; there is no server, so nothing is sent, and a site joins only
  when it is added to `allowed_peers` by hand.
- **Our agent card.** The page's actions and partner calls in plain words, beside the
  `agent-manifest.json` this site really serves.
- **Ask the desk.** Each answer ends with its source. The panel beside the chat says what
  the desk can see and how it stays safe.
- **Traces and cost.** In Live run, each ledger entry carries its runtime trace span:
  select it to save that call's trace as JSON, with anything that looks like her name,
  phone or cover number masked. The Agent cost card counts the model calls in this tab:
  $0 in demo mode, and tokens with your own key, since only your provider sees its prices.

## Test

```bash
bun test
```

Runs our own tests in `tests/`: no green, teal or purple, gradients, glass blur or emoji
in any site; the demo notice first on every page; each site's shared assets up to date;
the site config; the clinic's request text, privacy guard, live board, ledger and
handover; the partners' rules; and demo mode's script.

```bash
bun run check
```

Runs these checks:

- each site's copy of the shared assets is up to date;
- a secret scan over every file, using the challenge's own key patterns from
  `conformance/secret_scan.mjs`, which refuses `.env` and `.dev.vars` files;
- for each site that has a network: its `runtime/` is an unchanged copy of the skill's,
  `build_network.mjs --check` passes, and its skill tests pass with `node --test`.

```bash
bun run ci
```

Runs both, as CI does (`.github/workflows/ci.yml`, on every push to `main` and every pull
request).

## Edit shared assets

`shared/` is the source for what every site carries: the demo notice style
(`demo-notice.css`), the runtime's own colours repainted in the brief's palette
(`runtime-palette.css`) and the self-hosted fonts (`fonts/`, from `@fontsource`, each with
its OFL licence). Each site deploys alone, so it holds its own copy in
`sites/<id>/shared/`. After you change `shared/` or the fonts in `sites.config.ts`, run:

```bash
bun run sync
```

and commit the result. `bun test` fails while a copy is stale.

The clinic uses **Plus Jakarta Sans** for text (`--rr-font`, weights 400 to 800) and
**Space Grotesk** with tabular figures for timers, money, counts and references
(`--rr-num`, 500 to 700), so digits keep their width as a timer ticks. **Overpass Mono**
(`--rr-mono`) is kept only for quoted request text in the ledger and consent card, and
for code. Each font keeps its latin and latin-ext subsets, because ₦ is in latin-ext.
`tests/fonts.test.ts` checks every font file is there with its OFL licence, and reads the
clinic's font files to check each has ₦ and tabular figures. The partner sites keep their
own fonts. A font in `sites.config.ts` can carry `metrics` (ascent and descent overrides,
written into `fonts.css`) if its own metrics put text off the middle of buttons and
badges; neither clinic font needs one. To fetch the fonts again:

```bash
bun run fonts
```

## Layout

```text
sites.config.ts         the six sites: names, networks, fonts, local ports, Pages projects
sites/<id>/             one deployable static site per folder
  index.html            its pages (placeholders until Phases 2 to 4)
  css/tokens.css        its design tokens as CSS variables
  shared/               copied from shared/ by `bun run sync`; do not edit
shared/                 demo notice style and fonts, the source for every site
scripts/                bun scripts: setup, sync, fonts, dev, secret scan, skill checks
tests/                  bun tests
agentic-web.lock        the challenge repo commit we build against
docs/checkpoint.md      the skill's design checkpoint and where the brief and spec differ
```

## Deploy

Each site is its own Cloudflare Pages project, deployed with Cloudflare's `wrangler`
(run through `bunx`, so nothing is added to the project):

| Site | Pages project | Live URL |
|---|---|---|
| Referral Relay | `referral-relay` | https://referral-relay.pages.dev/ |
| Ikoyi Teaching Hospital | `rr-ikoyi-teaching` | https://rr-ikoyi-teaching.pages.dev/ |
| Mainland General Hospital | `rr-mainland-general` | https://rr-mainland-general.pages.dev/ |
| Lekki Specialist Clinic | `rr-lekki-specialist` | https://rr-lekki-specialist.pages.dev/ |
| Lagos Blood Service | `rr-lagos-blood` | https://rr-lagos-blood.pages.dev/ |
| Harbour Health Cover | `rr-harbour-health` | https://rr-harbour-health.pages.dev/ |

Log in to Cloudflare once:

```bash
bunx wrangler@4 login
```

Or, instead of logging in, set `CLOUDFLARE_API_TOKEN` in your shell to a token with
**Cloudflare Pages: Edit**. Never put the token in a file in this repo.

Check what would be uploaded, without deploying:

```bash
bun run deploy --dry-run
```

Deploy all six:

```bash
bun run deploy
```

The script builds the clinic's network with the partners' `pages.dev` URLs, copies each
site to `.wrangler/stage/` without its tests, creates any missing Pages project, uploads
it, and then builds the network again for this computer, so the repo is unchanged. It
stops if Cloudflare gives a project a different address (a `pages.dev` name someone else
has taken). To deploy only some sites, name them: `bun run deploy ikoyi-teaching`.

Then run the challenge's check on the live clinic (Node 22):

```bash
bun run check:live
```

## Keys

A visitor's key goes from their browser straight to the model provider they choose. It
never reaches any server of ours. Never commit a key: CI fails on one.
