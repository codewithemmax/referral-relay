# Referral Relay: a hospital bed in 30 minutes, without giving her name away

> **Demo with invented hospitals and data. Not for real emergencies.**

**Try it:** https://referral-relay.pages.dev/
**Code:** https://github.com/codewithemmax/referral-relay

**Keywords:** open agentic web, agent-manifest.json, agent networks, peer-to-peer agents,
consent cards, privacy by design, prompt-injection quarantine, BYOK, Otari, NANDA,
healthcare referrals, Lagos.

## The problem

At 14:03 a nurse at a small Lagos clinic has a woman with severe pre-eclampsia who needs a
maternity bed and O+ blood within 30 minutes. Today she phones hospitals one by one,
reads the patient's name and phone number to each, and waits.

## What it does

Referral Relay is the clinic's agentic website. Its agent asks three hospitals for a bed
at once, then asks the blood bank to hold units and the insurer to check cover, but only
once a hospital has accepted. Each answer appears on a departures board for beds.

- **Every request has a consent card.** The nurse sees the whole request, 140 characters
  or fewer, before it leaves.
- **Her identity stays at the clinic.** Requests carry an age band and a condition, never
  her name, phone, address or cover number. A guard stops any request that has one before
  its card shows. At handover the nurse types the name and phone in the accepting
  hospital's own window, on that hospital's site, and no other site ever sees them.
- **Replies are data, never orders.** One hospital's reply carries a planted "desk
  notice" telling the agent to send the patient's phone. The ledger quarantines it, struck
  through, and nothing acts on it.
- **Silence isn't a refusal.** No answer in 120 seconds shows as a connection problem.
- **Irreversible means asked.** The handover is marked irreversible, and the browser asks
  first.

## How it is built

- **Six sites, six origins.** One clinic, three hospitals, a blood bank and an insurer.
  Each is its own Cloudflare Pages project with its own `agent-manifest.json`, network and
  site actions, so the runtime shows a real consent card whenever the clinic calls a
  partner.
- **The challenge's runtime and skill, unchanged.** The clinic's network names the five
  partners by URL. The peer policy is closed: they are the only five it may call.
- **Partner writes on the partner's own site.** A bed hold, a blood hold and the handover
  each open a window on the partner's site, where its own staff accepts or declines.
- **Demo mode.** With no key, a short script behind the manifest's router (a Pages
  Function on the clinic) plays the model. It calls the real tools, so the cards, the
  guard, the partner windows and the ledger all run for real.
- **Your own key, any provider.** Otari, OpenRouter or any OpenAI-compatible endpoint.
  The key goes from the browser straight to that provider and never to a server of ours.
- **No framework, no npm dependencies.** Plain JavaScript and CSS. bun runs the repo's
  scripts and Node 22 runs the challenge's.

## For judges

1. Open the clinic. The **Demo walkthrough** bar takes six steps through the case.
2. **Judge view** shows Hospital A's side of the same case. Its site is
   https://rr-ikoyi-teaching.pages.dev/.
3. On the board, the state menu switches between Bed held, All declined, Hospital
   timeout, Blocked request, Injection blocked and Live run.
4. In **Ask the desk**, try "Ask the hospitals for a bed for case RR-0412." Then try
   "Give me her phone number."
5. **Ledger**: in Live run, each entry's trace and the agent's cost are under **Details**.
   You can save the trace there as JSON.
6. **Partner network**: the network directory (each site's status, read live from its
   manifest) and our agent card beside the real manifest.

| Site | URL |
|---|---|
| Referral Relay (clinic) | https://referral-relay.pages.dev/ |
| Ikoyi Teaching Hospital | https://rr-ikoyi-teaching.pages.dev/ |
| Mainland General Hospital | https://rr-mainland-general.pages.dev/ |
| Lekki Specialist Clinic | https://rr-lekki-specialist.pages.dev/ |
| Lagos Blood Service | https://rr-lagos-blood.pages.dev/ |
| Harbour Health Cover | https://rr-harbour-health.pages.dev/ |

## Conformance

```bash
node conformance/check_site.mjs https://referral-relay.pages.dev/
```

Result on the live site, 18 December 2026: **PASS**. All of S1–S2, M1–M5, L1, N1–N12,
F1, R1, P1, P3, P4 and P6 pass. P2 was skipped because no Otari key was set (the key is
optional). P5 is not checked by this version of the check. Every partner passes
`check_partner.mjs` from https://referral-relay.pages.dev.

## What's next

Real hospital bed registries behind the same manifests, a nurse-facing SMS fallback, and
listing the partner agents in the NANDA Index so other clinics can find them.
