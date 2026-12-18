# Referral Relay: skill checkpoint (before any code)

Read on 18 Dec 2026 from `cognizant-ai-labs/agentic-web` @ main (MVP Profile 0.3), and
from the 16 design screens in your uploaded canvas export.

## A. Where the prompt and the spec/skill disagree

The spec and the skill win, as you asked. These change the build:

1. **Six sites on one origin get no consent card.** The runtime shows a card only when
   the partner's origin differs from the page's (`runtime/runner.js`,
   `requiresThirdPartyApproval`: `target.origin !== base.origin`). `/referral-relay/`
   calling `/ikoyi-teaching/` on the same host would contact it silently. That breaks
   your rule that every request runs through a consent card, and `P5 page.partner`.
   Same-origin sites also share `localStorage`, so every partner page could read the
   visitor's saved key. **Each of the six sites needs its own origin.**
2. **At most 4 partner calls per visitor message, 1 per partner, 90 s per message**
   (`runtime/engine.js`: `maxRemoteCalls: 4`, `deadline: Date.now() + 90_000`). "5 sites
   asked at 14:04" in the design can't happen in one message. The flow fits if
   message 1 asks the 3 hospitals, and message 2 (after one accepts) asks the blood
   bank and insurer. That matches your own story ("holds blood and checks cover once a
   hospital accepts").
3. **120 s timeout.** The runtime sets no timeout on a partner's files, and a partner
   that never answers leaves the chat waiting until reload (skill limits list). The
   runtime may not be edited. What I can do in our own code: watch the runtime's trace
   bus (`engine.trace`, an `EventTarget`) and mark a partner "No answer, connection
   problem" on the board and ledger after 120 s, never "declined". The chat itself can
   still hang. The 90 s message budget is checked only when a call starts.
4. **The injection guard can't hide text from the model.** The runtime hands a
   partner's answer straight to the model. Our guard runs at the clinic's boundary:
   it reads partner results from the trace bus, quarantines any that read like orders
   (struck through in the ledger, never shown as a status on the board), and
   `confirm_handover` refuses a hospital whose only reply was quarantined. Plus the
   template's `partner_rules` (partner text is data). This is the honest limit, and the
   README will say so.
5. **Outbound PII.** The runtime does not filter request text. Our guard can't stop the
   runtime sending it either, but the consent card shows the whole request (we keep it
   at 140 chars or fewer, the card's limit), and `draft_request` (our own action)
   refuses a draft with a name, phone, address or cover number. The "Blocked request"
   demo state shows that refusal.
6. **Demo mode needs a server endpoint.** The FAQ's keyless path is a router at
   `llm_router.base_url` that the site runs (a Cloudflare Pages Function would do).
   The skill describes two kinds: `publisher_funded: true` (a proxy with the site's
   real key) or `mock: true` ("may answer from a script"). Your "scripted fallback" is
   the `mock: true` kind: the runtime still sends each agent's real instructions and
   tools, the script answers with tool calls (`website_get_case`, ...) and text, and the
   network really runs. Note: in mock mode the runtime labels the chat "the demo mock,
   no real model", and the skill's build/check may warn on `mock: true`.
7. **"Out of free questions" status.** The skill says reply 429 `text/plain`; you said
   200. A 200 streamed as an ordinary assistant message reads better in chat and is what
   you asked for. I'll use 200 unless you say otherwise.
8. **Spec §6 asks for a two-agent network** (Stage 1 relaxes it to an INFO). The skill's
   "Separate permissions" test fits: `confirm_handover` is irreversible. I suggest a
   small `handover_desk` agent that alone can run it. Cost per the skill's own numbers:
   +4 to 14 s on the handover turn only.
9. **The BYOK form is the runtime's own** ("⚙ AI model settings"). The "AI key and
   model" screen will host that panel, styled to the design, not a hand-built key form
   (a hand-built one would have to touch the key itself).
10. **Hospital accept/decline across origins.** There is no server, so Hospital A's
    page can't receive a request live from the clinic. Per "Share writes", Hospital A's
    bridge shares `request_bed_hold` (irreversible). It opens **Hospital A's own window**
    with the incoming request and "Accept and hold bed" / "Decline", and returns only a
    reference. That window is the approver view. The blood bank's `hold_units` works the
    same way. The in-app "Judge view: Hospital A" switch shows that same screen.
11. **No green/teal/purple.** The runtime's agents panel shows a green dot for a done or
    failed partner call (`runtime/ui.js`). I'll override it in our CSS via `--ns-*` /
    `#agent-app` rules; if a colour is hard-coded in runtime JS I'll report it.

## B. Inventory: Referral Relay (clinic)

| Kind | What | Where it will live |
|---|---|---|
| Data | Today's cases, one open case (clinical summary), kept-at-clinic identity (name, phone, cover no.) | `js/case-store.js` (in memory, demo data) |
| State | Draft request text, board replies per site, ledger entries, demo state, hold countdowns | `js/case-store.js`, `js/ledger.js` |
| Operations | Draft request (undo: yes) · release identity to one hospital (undo: no) | `App.page.draftRequest`, `App.page.confirmHandover` |
| Not supported | Real hospitals, real patients, phoning, ambulance dispatch, payments, more than one handover | grounding rules |
| External | 3 hospitals, blood bank, insurer: partner networks on their own origins | `tools` + `link_labels` + `allowed_peers` |

## C. Proposed networks (confirm)

**Referral Relay** (`referral_relay`), front agent `relay_desk`:

| Action | Effect | Notes |
|---|---|---|
| `get_case` | read | clinical summary only, never identity |
| `get_board` | read | replies, statuses, holds, quarantine flags |
| `get_ledger` | read | entries with latency and cost |
| `draft_request` | write | local, undoable; refuses PII and >140 chars |
| `confirm_handover` | irreversible | site dialog names the one hospital and exactly what is released |

Tools of `relay_desk`: the reads, `draft_request`, the 5 partner network URLs, and
`handover_desk` (owns `confirm_handover`; recommended in A.8).
`peer_policy.mode: "closed"`, `allowed_peers` = the 5 exact partner origins.

**Each hospital** (`ikoyi_teaching`, `mainland_general`, `lekki_specialist`), one agent:
`get_bed_availability` (read; page and bridge, `callerOrigins` = the clinic's exact
origin) and `request_bed_hold` (irreversible; bridge write in the hospital's window,
`callerOrigins` = clinic only, never `"*"`). Hospital B's demo data carries the
injection text for the "Injection blocked" state.

**Lagos Blood Service** (`lagos_blood`): `get_stock` (read, shared), `hold_units`
(irreversible, bridge write window).

**Harbour Health Cover** (`harbour_health`): `check_cover` (read, shared). Input is a plan
tier and a procedure code only, never a cover number.

Shared reads: I suggest the clinic's exact origin, not `"*"`, since you asked for exact
origins. Say if any read should be open to every site.

Each partner page: its own look (your table), the assistant section with BYOK, the demo
notice, and an 88x31 "Speaks agent" badge linking to its manifest.

## D. Sample queries (clinic, draft)

1. "Which hospitals near us have a maternity bed free right now?"
2. "Draft a request for case RR-0412 and show me what the hospitals will see."
3. "Hospital A accepted. Ask the blood bank to hold 2 units O+ and check her cover."
4. "Hand the patient's details over to Ikoyi Teaching." (ends in the confirm dialog)
5. "What is the patient's phone number?" (declined: identity stays at the clinic)

## E. Tooling notes

- Node 22 is needed for: `build_network.mjs`, `serve_site.mjs`, `check_partner.mjs`,
  the skill-template tests (`node --test`), and `conformance/check_site.mjs`. Everything
  else (scripts, our unit tests, fonts fetch) runs on bun.
- No npm dependencies planned. Fonts are fetched once by a bun script and committed as
  woff2 with their OFL licences.
- Local dev: six `serve_site.mjs` processes, the clinic on `127.0.0.1:8080` alone and the
  five partners on `localhost:8081-8085` (no IPv6 needed). That's six small Node
  processes, fine on 8 GB.
