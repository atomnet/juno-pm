# Prototype · Juno

> Module 2 · Prototype the Idea Worth Building. The working build that tests your idea, made with your build tool of choice.

## Prototype link

https://atomnet.github.io/juno-pm/02-prototype/

_(Source files live in [`02-prototype/`](index.html). Once pushed to `main` with GitHub Pages enabled from the repository root, this URL serves the interactive prototype live.)_

## What it demonstrates

This prototype proves Juno's core end-to-end feedback ingestion and brief-refresh loop for RocketShip PMs:

1. **Add new feedback with automatic ticket IDs:** A PM selects a source channel (Support Ticket, Customer Email/Call, or Internal Slack) and enters verbatim feedback; Juno automatically assigns the next sequential ticket ID (`TKT-####`, `CUST-###`, or `SLACK-##`).
2. **Module 1 skill-powered brief refresh:** Submitting feedback runs Juno's [Module 1 skill](../01-prompting/skill-file.md) rules—either live via the user's own **Gemini API key** (stored in `sessionStorage` only) or out-of-the-box in zero-cost **Demo Mode**—to synthesize a ≤ 20-word, citation-backed bullet, place it in the right existing or newly created category, and flag out-of-scope requests under `Low Priority / Out of Scope` with `[Suggested: Low Priority]`.
3. **Similar-ticket merge suggestions with full provenance:** When new feedback closely matches an existing ticket, Juno surfaces a non-destructive merge suggestion. Accepting the merge consolidates the brief bullet into the existing ticket and preserves the verbatim record of every original report inside the merged ticket's description—inspectable in the expandable right-hand citation viewer.
