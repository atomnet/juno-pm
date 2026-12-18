# Prototype · Juno

> Module 2 · Prototype the Idea Worth Building. The working build that tests your idea, made with your build tool of choice.

## Prototype link

https://atomnet.github.io/juno-pm/02-prototype/

_(Source files live in [`02-prototype/`](index.html). Once pushed to `main` with GitHub Pages enabled from the repository root, this URL serves the interactive prototype live.)_

## What it demonstrates

This prototype models RocketShip's unified **Juno Management Portal**—bringing together the live Product Brief and expandable citation viewer (Module 1), manual feedback intake and duplicate-merge review (Module 2), and the embedded Single-Shot Agent Chat and harness inspector (Modules 3–4). Its core Module 2 loop proves Juno's end-to-end feedback ingestion and brief refresh:

1. **Add new feedback with automatic ticket IDs:** A PM selects a source channel (Support Ticket, Customer Email/Call, or Internal Slack) and enters verbatim feedback; Juno automatically assigns the next sequential ticket ID (`TKT-####`, `CUST-###`, or `SLACK-##`).
2. **Module 1 skill-powered brief refresh:** Submitting feedback runs Juno's [Module 1 skill](../01-prompting/skill-file.md) rules—either live via the user's own **Gemini API key** (stored in `sessionStorage` only) or out-of-the-box in zero-cost **Demo Mode**—to synthesize a ≤ 20-word, citation-backed bullet, place it in the right existing or newly created category, and flag requests outside RocketShip's PM-maintained scope rubric under `Out of Scope / Needs Review` with a non-binding `[Suggested: Out of Scope]` tag (never ranking in-scope work).
3. **Similar-ticket merge suggestions with full provenance:** When new feedback closely matches an existing ticket, Juno surfaces a non-destructive merge suggestion. Accepting the merge consolidates the brief bullet into the existing ticket and preserves the verbatim record of every original report inside the merged ticket's description—inspectable in the expandable right-hand citation viewer.

### Later harness upgrades (Modules 3 & 4)

The live build was extended in Modules 3 and 4 ([juno-agent.js](juno-agent.js), synced with [prd.md](../03-harness-prd/prd.md) and [agent-skill-file.md](../03-harness-prd/agent-skill-file.md)) to demonstrate Juno's full 6-surface agent harness:

4. **Chat with Juno (Single-Shot Agent Conduit):** A collapsible chat pane where PMs can query the brief, search or open cited tickets, submit new feedback via chat, and save explicit PM preferences (180-day TTL, human outranks model)—running in either zero-cost Demo Mode or live via the user's Gemini API key with a live model fetcher.
5. **Enforced harness guardrails & HITL approvals:** Implements bounded ReAct execution (max 3 internal tool steps, max 1 HITL write/merge proposal per turn, top-20 search cap with ≤ 280-char snippets), strict permissions (`read: auto`, `draft: auto`, `write: confirm`, `send: blocked`), `[UNTRUSTED_TICKET_DATA]` prompt-injection framing with deterministic argument-hijack blocking, loud `empty_body` ticket flagging, and synchronous pre-ship citation verification.
6. **Harness Debug Inspector:** Toggling **Debug** in the header opens a live inspector displaying all six PRD harness surfaces and a real-time trace of tool calls, permission checks, and verification gates.
