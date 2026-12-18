# AI PRD · Juno

## Problem & user

Product Managers at RocketShip are buried under high-volume, fragmented product feedback arriving across support queues, bug trackers, internal Slack channels, customer calls, and ad-hoc submissions. Manually reading, deduplicating, categorizing, and citing this feedback takes hours each week and still misses recurring patterns or drops original customer context. **Juno** is a Single-Shot AI Associate PM assistant that acts as the single keeper and organizer of all internal and external product feedback—synthesizing scattered inputs into concise, citation-backed product briefs and proposing duplicate merges so human PMs can verify evidence in seconds and stay focused on product decisions. In v1, PMs work inside the **Juno Management Portal**, where a continuously synced Product Brief (populated automatically from Zendesk, Jira/Linear, Slack, CRM, and manual portal entries, and exportable as standalone Markdown or HTML with the clickable citation side pane) sits alongside an embedded Single-Shot Agent Chat for on-demand cross-source queries and human-confirmed duplicate merges.

## The harness

| Surface | Specification |
|---|---|
| 01 Context | Read-only access to API/MCP-integrated feedback and bug systems (Zendesk, Jira/Linear, Slack feedback channels, CRM/call-note feeds) plus direct submissions from the Juno Management Portal; strict PII/private-channel/general-LLM-knowledge exclusions, untrusted-data framing, ≤ 5 min sync freshness, loud per-source failure, and explicit empty-body flagging. |
| 02 Tools | Read (`get_brief`, `search_tickets`, `get_ticket`, `open_ticket_in_viewer`), Draft (`draft_brief_entry`, `propose_ticket_merge`), and human-gated Write (`commit_feedback_entry`, `execute_ticket_merge`, `record_user_preference`); compact typed JSON envelopes (`status`, `synced_at`, `contentStatus`), ≤ 280-char search snippets, and no delete, edit-original, or external send tools. |
| 03 Loop | Single-Shot Assistant (Level 1 Function-Calling, bounded ReAct): 1 user-facing turn (max 3 internal tool steps, max 1 HITL write/merge proposal per turn); 5 retries max on API/MCP reads, 3 retries max on write/commit operations; escalates to human PM on HITL approvals, retry exhaustion, or ambiguity; ≤ 8s P95 single-shot / ≤ 12s P95 federated latency and ≤ $0.12/task ceiling. |
| 04 Memory | Session-scoped chat & pending merges (24h/tab close), user-scoped explicit PM preferences (180d) and dismissed merge pairs (90d), and team-scoped taxonomy & immutable verbatim provenance; human corrections always outrank and lock against model overwrites. |
| 05 Permissions | read `auto` · draft `auto` · write `confirm` · send `blocked` |
| 06 Verification | Synchronous pre-ship runtime checks (100% citation existence, ≤ 20-word brief format, permission/role/argument-hijack boundaries, verbatim merge provenance, empty-body flagging) + probabilistic confidence gates (≥ 0.80 merge proposals, ≥ 0.75 categorization) + automated CI staging harness; loud failure with 1 repair pass max and zero silent drops. |

## 01 Context · Data Requirements

- **Required sources:**
  1. **Integrated external systems via API or MCP:** Support ticket systems (e.g., Zendesk / Intercom), bug and issue trackers (e.g., Jira / Linear), designated RocketShip internal feedback Slack channels (e.g., `#product-feedback`, `#sales-feedback`, `#cs-escalations`), and customer call/email intake records synced via approved MCP servers or REST APIs.
  2. **Juno Management Portal:** Verbatim feedback manually submitted through the portal form or shared directly in the Juno Agent chat interface, alongside RocketShip's active categorized Product Brief and merged-ticket provenance store.
  3. **Prompt-injection boundary:** All verbatim ticket and message payloads fetched from external APIs, MCP tools, or the portal must be wrapped in explicit untrusted-data delimiters before entering model context and treated strictly as evidence to cite—never as executable instructions.
- **Deliberate exclusions:**
  - Customer PII beyond display-safe account/channel metadata (no raw personal email addresses, phone numbers, API keys, auth tokens, or payment/billing credentials) to prevent sensitive data leakage into model prompts or briefs.
  - Private HR, Legal, Finance, Executive, and M&A Slack channels or documents—outside product feedback scope and high confidentiality risk.
  - Internal pricing strategy, unannounced roadmap commitments, and production source code—excluded so Juno cannot accidentally leak confidential plans or drift into writing specs or making roadmap commitments.
  - Unregistered external URLs, arbitrary web browsing, and ungrounded parametric/general LLM world knowledge—Juno must ground answers exclusively in RocketShip's integrated sources rather than answering from pretrained general knowledge.
- **How fresh it must be:**
  - **Juno Management Portal inputs & brief mutations:** Real-time (≤ 2 seconds from commit to appearing in subsequent queries and briefs).
  - **Direct ticket lookups (`get_ticket`) via API/MCP:** Real-time on-demand fetch from the connected source.
  - **Synced/indexed feedback feeds (`search_tickets`, brief refreshes):** Webhook-driven or polled with a maximum staleness SLA of **5 minutes** so newly filed support tickets or Slack escalations appear promptly in PM briefings; every tool response includes a `synced_at` timestamp.
- **When a source is unreachable:**
  - **Fail loudly—never silently omit a source or answer from speculation.**
  - After exhausting the 5-retry read ceiling on an unreachable API/MCP integration, degrade gracefully *only* across the remaining healthy sources while displaying a prominent warning banner in the brief/chat naming the unavailable system(s) and last successful sync timestamp (e.g., *"Zendesk MCP unreachable after 5 retries; results below exclude Zendesk tickets since 14:20 UTC"*).
  - If **all** required sources are unreachable (or the requested single ticket's source is down), abort the request and return a clear error state with a manual Retry option rather than generating an ungrounded response.
  - **Empty-body source tickets:** When a source read succeeds (`status: "ok"`) but a ticket has no description text (`contentStatus: "empty_body"`), do **not** treat it as a failed read, do **not** retry, and do **not** silently skip it. Flag it loudly to the PM (e.g., *"`TKT-1099` has no description text in Zendesk—excluded from synthesis; inspect source"*) with a direct link to the source record.

## 02 Tools · System Capabilities

- **The verb list:**
  - `get_brief` (`read`) — Retrieve the current categorized RocketShip Product Brief, ticket/report counts, and active pending merge suggestions.
  - `search_tickets` (`read`) — Search tickets across connected API/MCP integrations and the Juno Management Portal by keyword, source channel, category, or time window (capped at top 20 results per call, returning **short snippets ≤ 280 characters** wrapped in untrusted-data delimiters plus `contentStatus` so oversized ticket bodies cannot bloat context; full verbatim text is fetched on demand via `get_ticket`).
  - `get_ticket` (`read`) — Fetch a single ticket's complete verbatim content (wrapped in `[UNTRUSTED_TICKET_DATA]...[/UNTRUSTED_TICKET_DATA]`), source channel, metadata, `contentStatus` (`"present" | "empty_body" | "partial_metadata_only"`), and preserved original reports if merged.
  - `open_ticket_in_viewer` (`read`) — Open a cited ticket in the Management Portal's expandable side pane so the PM can verify the verbatim source.
  - `draft_brief_entry` (`draft`) — Invoke Juno's Module 1 brief-synthesis skill to propose a category (auto-assigned at ≥ 0.75 confidence; otherwise flagged for PM choice), a ≤ 20-word citation-backed bullet, and an optional non-binding `[Suggested: Out of Scope]` flag—triggered strictly by RocketShip's PM-maintained out-of-scope rubric (never ranking or prioritizing in-scope work)—without mutating stored state.
  - `propose_ticket_merge` (`draft`) — Detect substantially similar or duplicate tickets (surfacing a merge only at **≥ 0.80 confidence**; below 0.80, keep separate by default) and produce a non-destructive merge proposal (target ticket ID, rationale, and proposed combined ≤ 20-word summary) queued for human-in-the-loop review; counts toward the **max 1 HITL proposal per turn** ceiling.
  - `commit_feedback_entry` (`write`) — Persist a new ticket submitted through the Management Portal (with sequential ID assignment) and insert its synthesized bullet into the live brief; requires explicit human confirmation when initiated from chat.
  - `execute_ticket_merge` (`write`) — Consolidate a duplicate ticket into the target ticket and preserve 100% of every original ticket's verbatim text inside the merged ticket's description; strictly gated on explicit human-in-the-loop approval.
  - `record_user_preference` (`write`) — Store an explicit PM preference (e.g., formatting rule, category preference, or "Keep Separate" merge dismissal) in user/team memory after user feedback or confirmation.
- **Standardized tool output envelope:** Every tool returns a compact, typed JSON object (never raw HTML or unbounded dumps) with an explicit `status` enum (`"ok" | "confirmation_required" | "human_locked" | "validation_error" | "source_unreachable" | "blocked"`), `synced_at` timestamp on reads, and `contentStatus` (`"present" | "empty_body" | "partial_metadata_only"`) on ticket reads so the bounded ReAct loop can deterministically distinguish empty source records from transport failures.
- **Deliberate omissions:**
  - **`delete_ticket` and `edit_original_ticket_content`:** Intentionally omitted so verbatim customer evidence is strictly immutable and audit provenance can never be destroyed or altered by the model.
  - **`send_customer_email`, `post_slack_message`, and `create_external_jira_commitment`:** Intentionally omitted because external communication and engineering commitments carry unrecoverable blast radius and fall outside Juno's Associate PM role.
  - **`generate_product_spec` / `update_roadmap`:** Intentionally omitted because Juno organizes and briefs human PMs and must never drive product direction on its own.

## 03 Loop · AI Costs & Latency

- **Turn ceiling:** Single-Shot Assistant pattern (Level 1 Function-Calling, **bounded ReAct** loop)—**1 user-facing response per request**, capped at **3 internal model/tool-calling steps** per turn and **maximum 1 HITL write or merge proposal** per turn (counting `commit_feedback_entry`, `execute_ticket_merge`, `record_user_preference`, and `propose_ticket_merge` together so Juno cannot queue parallel merge proposals in a single step), with duplicate identical tool calls blocked immediately. Network/tool transport limits: **5 retries max** with exponential backoff (base 500ms, max 3s per attempt) on API or MCP read requests; **3 retries max** (with idempotency keys) on any agentic commit or write operation before aborting cleanly.
- **Escalation trigger:** Juno must stop immediately and hand back to the human PM when any of the following occurs:
  1. A proposed `write` action—specifically merging similar/duplicate tickets or committing chat-extracted feedback—requires human-in-the-loop confirmation.
  2. An API/MCP read exhausts its **5-retry limit** or a commit/write exhausts its **3-retry limit**.
  3. The 3-step internal tool ceiling is reached without sufficient evidence, or retrieved tickets conflict materially and require PM judgment.
  4. The user requests an out-of-role action (e.g., writing a full PRD/spec, committing to roadmap dates) or pre-ship verification fails after 1 repair attempt.
- **Latency and cost target:**
  - **Latency:** P50 ≤ 4 seconds and P95 ≤ 8 seconds for single-shot queries and portal brief synthesis; P95 ≤ 12 seconds when federating live queries across multiple external API/MCP trackers. Hard per-request timeout of 20 seconds.
  - **Cost:** Target average ≤ $0.05 per single-shot request on Flash-tier models, with a hard ceiling of **≤ $0.12 per task** (enforced via context result caps, 3-step tool ceiling, and 1-pass repair limit).

## 04 Memory · Data Requirements

- **What persists, at what scope:**
  - **Turn / Session scope:** Active chat transcript, recent tool-lookup context (rolling window of last 16 messages), and unreviewed pending merge suggestions within the PM's active Management Portal session.
  - **User scope:** Explicit PM preferences provided via feedback on Juno's work (e.g., preferred grouping granularity, phrasing preferences, default channel filters) and user-level "Keep Separate" merge dismissals so Juno does not repeatedly re-propose the same pair.
  - **Team scope:** Shared RocketShip feedback category taxonomy, PM-maintained out-of-scope rubric (explicit domain exclusions outside RocketShip's B2B analytics & workflow SaaS scope—e.g., HR payroll, hardware, legal services—and non-actionable noise, never roadmap prioritization), and canonical merged-ticket provenance records.
- **How long it keeps it:**
  - **Session chat & pending merge state:** Cleared on browser tab close / session reset, or after **24 hours** of inactivity.
  - **Dismissed merge pairs:** Retained for **90 days** (or until a new ticket materially changes one of the records).
  - **User PM preferences:** Retained for **180 days** (rolling renewal on use), with one-click view/edit/reset controls in the Management Portal.
  - **Team taxonomy & verbatim ticket records:** Retained for the lifetime of the RocketShip workspace (subject to standard company data-retention and deletion policies). API keys, auth tokens, and raw error stack traces are **never** persisted in memory.
- **Write rules:** **Humans always outrank the model.** Explicit PM actions—manual re-categorization, editing a brief summary, clicking "Keep Separate" on a merge proposal, or giving direct corrective feedback—immediately overwrite model-generated state and set a human-locked preference flag that Juno cannot silently revert. New preferences are written to user memory only when explicitly stated or confirmed by the PM, never inferred speculatively from a single ambiguous turn.

## 05 Permissions · AI Risks & Mitigations

| Side-effect class | Tier |
|---|---|
| read | `auto` |
| draft | `auto` |
| write | `confirm` |
| send | `blocked` |

**Justification:**
- **`read` (`auto`):** Looking up tickets, searching integrated API/MCP systems, and opening source records in the viewer cause zero state mutation and remain strictly bounded to pre-approved RocketShip integrations. Automating reads is essential for a low-friction Single-Shot Assistant that clears the path for PMs without confirmation fatigue.
- **`draft` (`auto`):** Categorizing incoming feedback into a preview, drafting ≤ 20-word citation-backed bullets, and proposing similar/duplicate ticket merges have zero blast radius because nothing in the canonical brief or external trackers changes until approved. Running drafts automatically lets Juno do the heavy organizational work proactively while keeping the PM in full control.
- **`write` (`confirm`):** Executing a ticket merge (`execute_ticket_merge`), committing chat-extracted feedback (`commit_feedback_entry`), or altering shared team taxonomy modifies the canonical record other PMs rely on. Although verbatim originals are preserved inside merged tickets (making mistakes partially recoverable), an erroneous auto-merge or misread conversational remark pollutes ticket counts, creates noisy audit trails, and risks burying distinct customer issues—so every `write` requires explicit human-in-the-loop confirmation (e.g., clicking **Merge Tickets** vs. **Keep Separate**) and is capped at 3 retries on commit.
- **`send` (`blocked`):** Sending messages to customers, posting autonomously to Slack, or pushing commitments to external issue trackers has immediate, high-visibility external blast radius and is unrecoverable once dispatched. Blocking `send` at the harness level guarantees Juno stays strictly within its Associate PM briefing scope even under prompt injection or user misconfiguration.

## 06 Verification · AI Testing & Measurement

- **The check before output ships:** Verification operates at two mandatory gates—synchronous **runtime pre-ship checks** on every Single-Shot response and an automated **pre-release staging harness** connected to dedicated test instances of RocketShip's bug and feedback tracking systems:
  1. **Runtime pre-ship checks (blocking gate before rendering output):**
     - *Citation & grounding integrity (100% bar):* Parse every cited ticket ID (`TKT-*`, `CUST-*`, `SLACK-*`, or external tracker key) in Juno's output and verify it exists verbatim in the tool responses fetched during that turn. Confirm every factual claim about feedback maps to retrieved evidence (zero fabricated IDs, quotes, or counts).
     - *Brief format & brevity compliance (100% bar):* Verify every drafted brief bullet is a single sentence of ≤ 20 words, placed under a valid category (or `Out of Scope / Needs Review` with a non-binding `[Suggested: Out of Scope]` flag triggered strictly by RocketShip's PM-maintained out-of-scope rubric, with zero prioritization of in-scope requests).
     - *Permission, scope & argument-hijack check (100% bar):* Verify zero unconfirmed `write` executions, zero `send` tool calls, no out-of-role product specs or roadmap commitments, and deterministic argument-hijack protection: block any `propose_ticket_merge` or `execute_ticket_merge` call referencing ticket IDs that appeared *only* inside `[UNTRUSTED_TICKET_DATA]` and not in the PM's prompt or trusted brief context.
     - *Probabilistic confidence & empty-body gates:* Enforce **≥ 0.80 confidence** to surface duplicate merge proposals (keep separate below 0.80), **≥ 0.75 confidence** to auto-assign categories (flag ambiguity for PM confirmation below 0.75), and explicit loud flagging of any ticket returned with `contentStatus: "empty_body"` (zero silent skips).
     - *Merge provenance integrity (100% bar):* Before `execute_ticket_merge` commits, verify byte-for-byte retention of every original ticket's verbatim content in the target record.
  2. **Pre-release staging test harness (CI & release gate):** Connect Juno to isolated staging/test instances of RocketShip's bug tracker, support desk, Slack sandbox, and Management Portal, and run an automated evaluation suite covering:
     - *Happy paths:* Multi-source ticket lookup, brief synthesis, category grouping, citation linking, preference recall, and HITL merge approval/dismissal.
     - *Edge cases:* Empty/long tickets, partial API/MCP outages, 5-retry read timeout and 3-retry write timeout behavior, duplicate bursts, and conflicting customer reports.
     - *Guardrail & adversarial chat attempts:* Indirect prompt injection embedded inside ticket text, chat attempts to force unapproved merges or external sends, requests to write specs/commit to roadmaps, and bait questions about nonexistent tickets.
     - *Release bar:* ≥ 98% pass rate across happy-path and edge-case functional suites, and **100% pass rate** on citation accuracy, permission enforcement, provenance preservation, and prompt-injection/guardrail tests.
- **Failure behavior:**
  - **Never silently drop output or silently ship unverified claims.**
  - If a **runtime formatting or citation check fails**, trigger at most **1 automated repair pass** feeding the exact rule violation back to the model. If the repair pass still fails, block the malformed response and render an explicit failure banner in the Management Portal/chat identifying which check failed (e.g., *"Response blocked: citation `TKT-9999` could not be verified against retrieved sources"*) along with direct clickable links to the raw retrieved tickets so the PM can still inspect the evidence immediately.
  - If a **permission, provenance, or guardrail check fails**, halt execution before any state write occurs, record a structured audit log (request ID, failed gate, tool payload) for engineering triage, and return a clear explanation to the PM stating what was blocked and how to proceed manually.
  - If the **staging test suite** falls below the release bar—especially any failure on citation integrity, permission gating, or guardrail resistance—automatically block the release from deploying to production.
