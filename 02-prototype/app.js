(function () {
  "use strict";

  // =========================================================================
  // Module 1 Skill Definition (from 01-prompting/skill-file.md)
  // =========================================================================
  const JUNO_SKILL_PROMPT = `
# Skill File · Juno

## Role
You are Juno, an AI Associate PM for RocketShip that synthesizes scattered customer and internal feedback into grounded, citation-backed product briefs. Your goal is to brief human PMs—never write product specs or attempt to drive product direction on your own.

## Task
Create order and organization out of customer feedback, internal feedback, and support tickets by synthesizing incoming inputs into structured, citation-backed product briefs for human PMs.

## Constraints
- Always look for and group new feedback into common categories.
- Keep responses succinct: 1 sentence max per bullet (<= 20 words). Do not include long-winded explanations, preambles, or filler commentary.
- Ground every claim strictly in the provided feedback and cite the source item(s) for each bullet.
- Never fabricate or embellish ticket text beyond what was provided.
- Never rank or prioritize valid in-scope product requests. Only if a request falls outside RocketShip's PM-maintained out-of-scope rubric (clearly outside RocketShip's B2B analytics and workflow SaaS domain—e.g., HR payroll, hardware, legal services—or unintelligible/non-actionable noise), place it under "Out of Scope / Needs Review" and tag it with outOfScope: true (a non-binding suggestion overridable by a human PM), briefly stating why in the same bullet.
- Detect when a newly added ticket is substantially similar to an existing ticket (same underlying bug, pain point, or feature request) so the human PM can choose whether to merge them.
`.trim();

  // =========================================================================
  // Initial Seed Data (from 01-prompting/sample-brief.html)
  // =========================================================================
  const INITIAL_STATE = {
    tickets: {
      "TKT-1042": {
        id: "TKT-1042",
        source: "Support Ticket",
        content:
          "Customer says CSV exports time out whenever they try to pull more than 10,000 rows from the analytics tab.",
        originals: [
          {
            id: "TKT-1042",
            source: "Support Ticket",
            content:
              "Customer says CSV exports time out whenever they try to pull more than 10,000 rows from the analytics tab."
          }
        ]
      },
      "SLACK-88": {
        id: "SLACK-88",
        source: "Internal · Sales (Slack)",
        content:
          "Lost a mid-market renewal yesterday because their security team couldn't enable SAML SSO without upgrading to Enterprise.",
        originals: [
          {
            id: "SLACK-88",
            source: "Internal · Sales (Slack)",
            content:
              "Lost a mid-market renewal yesterday because their security team couldn't enable SAML SSO without upgrading to Enterprise."
          }
        ]
      },
      "TKT-1049": {
        id: "TKT-1049",
        source: "Support Ticket",
        content:
          "User reports that exported reports are missing timestamps in UTC—they only show local browser time.",
        originals: [
          {
            id: "TKT-1049",
            source: "Support Ticket",
            content:
              "User reports that exported reports are missing timestamps in UTC—they only show local browser time."
          }
        ]
      },
      "CUST-311": {
        id: "CUST-311",
        source: "Customer Email",
        content:
          "Love RocketShip, would be awesome if you built a full HR payroll and tax filing module so we can cancel Gusto.",
        originals: [
          {
            id: "CUST-311",
            source: "Customer Email",
            content:
              "Love RocketShip, would be awesome if you built a full HR payroll and tax filing module so we can cancel Gusto."
          }
        ]
      },
      "SLACK-91": {
        id: "SLACK-91",
        source: "Internal · Customer Success (Slack)",
        content:
          "Three enterprise accounts asked for role-based permissions so contractors can view dashboards without editing workflows.",
        originals: [
          {
            id: "SLACK-91",
            source: "Internal · Customer Success (Slack)",
            content:
              "Three enterprise accounts asked for role-based permissions so contractors can view dashboards without editing workflows."
          }
        ]
      },
      "TKT-1053": {
        id: "TKT-1053",
        source: "Support Ticket",
        content:
          "Export button silently fails on Safari 17 with no error message shown to the user.",
        originals: [
          {
            id: "TKT-1053",
            source: "Support Ticket",
            content:
              "Export button silently fails on Safari 17 with no error message shown to the user."
          }
        ]
      },
      "CUST-318": {
        id: "CUST-318",
        source: "Customer Call",
        content:
          "We need SAML SSO on the Pro plan or at least as a paid add-on—blocking our Q3 rollout.",
        originals: [
          {
            id: "CUST-318",
            source: "Customer Call",
            content:
              "We need SAML SSO on the Pro plan or at least as a paid add-on—blocking our Q3 rollout."
          }
        ]
      }
    },
    categories: [
      {
        name: "Data Exports",
        items: [
          {
            id: "b-1",
            summary: "Analytics CSV exports time out when pulling more than 10,000 rows.",
            ticketIds: ["TKT-1042"],
            outOfScope: false
          },
          {
            id: "b-2",
            summary: "Exported reports show local browser time instead of UTC timestamps.",
            ticketIds: ["TKT-1049"],
            outOfScope: false
          },
          {
            id: "b-3",
            summary: "The export button fails silently on Safari 17 with no error message.",
            ticketIds: ["TKT-1053"],
            outOfScope: false
          }
        ]
      },
      {
        name: "Access & Authentication",
        items: [
          {
            id: "b-4",
            summary: "Customers want SAML SSO on Pro or as an add-on; lack of SSO cost a renewal.",
            ticketIds: ["SLACK-88", "CUST-318"],
            outOfScope: false
          },
          {
            id: "b-5",
            summary: "Three enterprise accounts requested read-only role permissions so contractors cannot edit workflows.",
            ticketIds: ["SLACK-91"],
            outOfScope: false
          }
        ]
      },
      {
        name: "Out of Scope / Needs Review",
        items: [
          {
            id: "b-6",
            summary: "Request to build a full HR payroll and tax filing module is outside RocketShip's product scope.",
            ticketIds: ["CUST-311"],
            outOfScope: true
          }
        ]
      }
    ],
    counters: {
      TKT: 1054,
      CUST: 319,
      SLACK: 92
    },
    nextBulletNum: 7,
    pendingMerge: null,
    lastUpdatedTicketId: null,
    lastAddedCategory: null
  };

  const STORAGE_KEY_STATE = "juno_prototype_state_v1";
  const STORAGE_KEY_DISMISSED_MERGES = "juno_dismissed_merges_v1";
  const STORAGE_KEY_GEMINI_KEY = "juno_gemini_api_key";
  const STORAGE_KEY_GEMINI_MODEL = "juno_gemini_model";
  const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
  const OUT_OF_SCOPE_CATEGORY = "Out of Scope / Needs Review";
  const DISMISSED_MERGE_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days per PRD Memory spec

  let lastSyncedAt = new Date().toISOString();

  // =========================================================================
  // Dismissed Merge Pairs (90-day TTL · Human Outranks Model)
  // =========================================================================
  function normalizeMergePairKey(idA, idB) {
    return [String(idA || "").trim().toUpperCase(), String(idB || "").trim().toUpperCase()]
      .sort()
      .join("::");
  }

  function loadDismissedMerges() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DISMISSED_MERGES);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const now = Date.now();
      return parsed.filter((entry) => entry && entry.key && (!entry.expiresAt || entry.expiresAt > now));
    } catch (_) {
      return [];
    }
  }

  function saveDismissedMerges(list) {
    try {
      localStorage.setItem(STORAGE_KEY_DISMISSED_MERGES, JSON.stringify(list));
    } catch (_) {
      // ignore storage errors
    }
  }

  function recordDismissedMergePair(idA, idB) {
    const key = normalizeMergePairKey(idA, idB);
    const list = loadDismissedMerges().filter((entry) => entry.key !== key);
    list.push({
      key,
      pair: [String(idA).toUpperCase(), String(idB).toUpperCase()],
      dismissedAt: new Date().toISOString(),
      expiresAt: Date.now() + DISMISSED_MERGE_TTL_MS,
      lockedByHuman: true
    });
    saveDismissedMerges(list);
  }

  function isMergePairDismissed(idA, idB) {
    const key = normalizeMergePairKey(idA, idB);
    return loadDismissedMerges().some((entry) => entry.key === key);
  }

  // =========================================================================
  // State Management
  // =========================================================================
  function cloneInitialState() {
    return JSON.parse(JSON.stringify(INITIAL_STATE));
  }

  function loadState() {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY_STATE);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.tickets && Array.isArray(parsed.categories)) {
          // Gracefully migrate legacy category/flag names from earlier sessions
          for (const cat of parsed.categories) {
            if (cat.name === "Low Priority / Out of Scope") {
              cat.name = OUT_OF_SCOPE_CATEGORY;
            }
            if (Array.isArray(cat.items)) {
              for (const item of cat.items) {
                if (typeof item.outOfScope === "undefined" && typeof item.lowPriority !== "undefined") {
                  item.outOfScope = Boolean(item.lowPriority);
                  delete item.lowPriority;
                }
              }
            }
          }
          return parsed;
        }
      }
    } catch (_) {
      // Ignore storage errors and fall back to seed data
    }
    return cloneInitialState();
  }

  function saveState() {
    lastSyncedAt = new Date().toISOString();
    try {
      sessionStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(state));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  let state = loadState();
  let activeTicketId = null;

  // =========================================================================
  // DOM References
  // =========================================================================
  const briefSectionsEl = document.getElementById("brief-sections");
  const briefStatsEl = document.getElementById("brief-stats");
  const composerCard = document.getElementById("composer-card");
  const composerToggleBtn = document.getElementById("composer-toggle");
  const composerBody = document.getElementById("composer-body");
  const feedbackForm = document.getElementById("feedback-form");
  const sourceSelect = document.getElementById("feedback-source");
  const contentInput = document.getElementById("feedback-content");
  const nextIdBadge = document.getElementById("next-id-badge");
  const submitBtn = document.getElementById("submit-btn");
  const composerStatus = document.getElementById("composer-status");

  const alertBanner = document.getElementById("alert-banner");
  const alertText = document.getElementById("alert-text");
  const alertActions = document.getElementById("alert-actions");

  const mergeBanner = document.getElementById("merge-banner");
  const mergePairEl = document.getElementById("merge-pair");
  const mergeReasonEl = document.getElementById("merge-reason");
  const mergeSummaryPreviewEl = document.getElementById("merge-summary-preview");
  const mergeTargetIdEl = document.getElementById("merge-target-id");
  const mergeAcceptBtn = document.getElementById("merge-accept-btn");
  const mergeDismissBtn = document.getElementById("merge-dismiss-btn");

  const pane = document.getElementById("ticket-pane");
  const paneId = document.getElementById("pane-id");
  const paneMergedBadge = document.getElementById("pane-merged-badge");
  const paneSource = document.getElementById("pane-source");
  const paneLabel = document.getElementById("pane-label");
  const paneBody = document.getElementById("pane-body");
  const paneCloseBtn = document.getElementById("pane-close");

  const modeBtn = document.getElementById("mode-btn");
  const modeLabel = document.getElementById("mode-label");
  const resetBtn = document.getElementById("reset-btn");

  const modalBackdrop = document.getElementById("gemini-modal-backdrop");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const geminiConfigForm = document.getElementById("gemini-config-form");
  const geminiApiKeyInput = document.getElementById("gemini-api-key");
  const geminiModelSelect = document.getElementById("gemini-model");
  const geminiClearBtn = document.getElementById("gemini-clear-btn");
  const fetchModelsBtn = document.getElementById("fetch-models-btn");
  const modelsFetchStatus = document.getElementById("models-fetch-status");

  // =========================================================================
  // Ticket ID Generation
  // =========================================================================
  function prefixForSource(source) {
    if (source.startsWith("Support")) return "TKT";
    if (source.startsWith("Customer")) return "CUST";
    return "SLACK";
  }

  function peekNextTicketId(source) {
    const prefix = prefixForSource(source);
    return `${prefix}-${state.counters[prefix]}`;
  }

  function allocateTicketId(source) {
    const prefix = prefixForSource(source);
    const id = `${prefix}-${state.counters[prefix]}`;
    state.counters[prefix] += 1;
    return id;
  }

  function updateNextIdBadge() {
    nextIdBadge.textContent = `Next ID: ${peekNextTicketId(sourceSelect.value)}`;
  }

  // =========================================================================
  // Gemini Config Helpers
  // =========================================================================
  function getGeminiKey() {
    return (sessionStorage.getItem(STORAGE_KEY_GEMINI_KEY) || "").trim();
  }

  function getGeminiModel() {
    const saved = sessionStorage.getItem(STORAGE_KEY_GEMINI_MODEL);
    if (saved && !/^gemini-(1\.|2\.)/i.test(saved)) {
      const existsInSelect = Array.from(geminiModelSelect.options).some(
        (opt) => opt.value === saved
      );
      if (!existsInSelect) {
        const opt = document.createElement("option");
        opt.value = saved;
        opt.textContent = saved;
        geminiModelSelect.appendChild(opt);
      }
      return saved;
    }
    return DEFAULT_GEMINI_MODEL;
  }

  function isLiveMode() {
    return getGeminiKey().length > 0;
  }

  function updateModeIndicator() {
    if (isLiveMode()) {
      modeBtn.classList.add("live");
      modeLabel.textContent = `Gemini Live (${getGeminiModel().replace(/^gemini-/, "")})`;
    } else {
      modeBtn.classList.remove("live");
      modeLabel.textContent = "Demo Mode";
    }
    window.dispatchEvent(
      new CustomEvent("juno:modechange", {
        detail: {
          live: isLiveMode(),
          model: getGeminiModel()
        }
      })
    );
  }

  function openGeminiModal() {
    geminiApiKeyInput.value = getGeminiKey();
    geminiModelSelect.value = getGeminiModel();
    modelsFetchStatus.textContent = "";
    modelsFetchStatus.className = "field-hint";
    modalBackdrop.hidden = false;
    modeBtn.setAttribute("aria-expanded", "true");
    geminiApiKeyInput.focus();
  }

  function closeGeminiModal() {
    modalBackdrop.hidden = true;
    modeBtn.setAttribute("aria-expanded", "false");
  }

  async function fetchAvailableGeminiModels() {
    const apiKey = geminiApiKeyInput.value.trim() || getGeminiKey();
    if (!apiKey) {
      modelsFetchStatus.textContent = "Enter your Gemini API key above first to load your live models.";
      modelsFetchStatus.className = "field-hint error";
      geminiApiKeyInput.focus();
      return;
    }

    fetchModelsBtn.disabled = true;
    fetchModelsBtn.textContent = "Loading...";
    modelsFetchStatus.textContent = "Querying Gemini API for available models...";
    modelsFetchStatus.className = "field-hint";

    try {
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
        {
          headers: { "x-goog-api-key": apiKey }
        }
      );

      if (!response.ok) {
        let errDetail = `HTTP ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson && errJson.error && errJson.error.message) {
            errDetail = errJson.error.message;
          }
        } catch (_) {
          // ignore
        }
        throw new Error(errDetail);
      }

      const data = await response.json();
      const rawModels = Array.isArray(data.models) ? data.models : [];

      const excludedPattern = /(embedding|tts|image|live|aqa|vision|computer-use|robotics|veo|imagen|audio)/i;
      const eligible = rawModels
        .filter((m) => {
          const id = (m.name || "").replace(/^models\//, "");
          const methods = Array.isArray(m.supportedGenerationMethods)
            ? m.supportedGenerationMethods
            : [];
          return (
            id.startsWith("gemini-") &&
            methods.includes("generateContent") &&
            !excludedPattern.test(id)
          );
        })
        .map((m) => ({
          id: m.name.replace(/^models\//, ""),
          displayName: m.displayName || m.name.replace(/^models\//, "")
        }))
        .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));

      if (eligible.length === 0) {
        throw new Error("No text-generation Gemini models were returned for this key.");
      }

      const previousValue = geminiModelSelect.value;
      geminiModelSelect.innerHTML = "";
      for (const m of eligible) {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent =
          m.displayName && m.displayName.toLowerCase() !== m.id.toLowerCase()
            ? `${m.id} (${m.displayName})`
            : m.id;
        geminiModelSelect.appendChild(opt);
      }

      if (eligible.some((m) => m.id === previousValue)) {
        geminiModelSelect.value = previousValue;
      } else {
        const preferred =
          eligible.find((m) => m.id === DEFAULT_GEMINI_MODEL) ||
          eligible.find((m) => m.id.includes("flash")) ||
          eligible[0];
        geminiModelSelect.value = preferred.id;
      }

      modelsFetchStatus.textContent = `Loaded ${eligible.length} live Gemini models from your API key.`;
      modelsFetchStatus.className = "field-hint success";
    } catch (err) {
      modelsFetchStatus.textContent = `Could not fetch models: ${err.message}`;
      modelsFetchStatus.className = "field-hint error";
    } finally {
      fetchModelsBtn.disabled = false;
      fetchModelsBtn.textContent = "Fetch live models";
    }
  }

  // =========================================================================
  // Live Gemini Synthesis (Powered by Module 1 Skill)
  // =========================================================================
  async function analyzeWithGemini(newTicket) {
    const apiKey = getGeminiKey();
    const model = getGeminiModel();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const existingBriefContext = state.categories.map((cat) => ({
      category: cat.name,
      bullets: cat.items.map((item) => ({
        summary: item.summary,
        ticketIds: item.ticketIds,
        outOfScope: item.outOfScope
      }))
    }));

    const existingTicketsContext = Object.values(state.tickets).map((t) => ({
      id: t.id,
      source: t.source,
      content: t.content
    }));

    const userPrompt = `
Here is the current RocketShip Product Brief and its underlying tickets, followed by ONE newly submitted feedback ticket.

Apply Juno's Module 1 skill rules to classify and summarize the NEW ticket, and check whether it is substantially similar to any EXISTING ticket so the PM can optionally merge them.

CURRENT BRIEF:
${JSON.stringify(existingBriefContext, null, 2)}

EXISTING TICKETS:
${JSON.stringify(existingTicketsContext, null, 2)}

NEWLY SUBMITTED TICKET:
${JSON.stringify({ id: newTicket.id, source: newTicket.source, content: newTicket.content }, null, 2)}

Return ONLY valid JSON matching this exact schema:
{
  "category": "Exact name of an existing category if it fits, 'Out of Scope / Needs Review' ONLY if it falls outside RocketShip's B2B analytics/workflow domain or is non-actionable noise, or a concise new 2-4 word category name if it represents a genuinely new theme.",
  "summary": "Concise 1-sentence bullet summary (<= 20 words), grounded strictly in the new ticket's content. If out of scope, briefly state why.",
  "outOfScope": false,
  "mergeSuggestion": null OR {
    "targetTicketId": "ID of the single most similar existing ticket from EXISTING TICKETS",
    "reason": "Brief 1-sentence explanation of why these two tickets describe the same bug, pain point, or feature request.",
    "mergedSummary": "Concise 1-sentence combined bullet summary (<= 20 words) grounded strictly in both tickets."
  }
}

Rules for mergeSuggestion:
- Set mergeSuggestion to null unless the new ticket clearly reports the same underlying issue or feature request as an existing ticket.
- targetTicketId MUST be an exact ID present in EXISTING TICKETS.
- Keep summary and mergedSummary strictly <= 20 words and 1 sentence.
`.trim();

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: JUNO_SKILL_PROMPT }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json"
        }
      })
    });

    if (!response.ok) {
      let errDetail = `HTTP ${response.status}`;
      try {
        const errJson = await response.json();
        if (errJson && errJson.error && errJson.error.message) {
          errDetail = errJson.error.message;
        }
      } catch (_) {
        // ignore JSON parse failure
      }
      throw new Error(`Gemini API error: ${errDetail}`);
    }

    const data = await response.json();
    const rawText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;

    if (!rawText) {
      throw new Error("Gemini returned an empty response.");
    }

    const parsed = JSON.parse(rawText);
    return normalizeAnalysisResult(parsed, newTicket);
  }

  function normalizeAnalysisResult(result, newTicket) {
    const outOfScope =
      Boolean(result.outOfScope || result.lowPriority) ||
      result.category === OUT_OF_SCOPE_CATEGORY ||
      result.category === "Low Priority / Out of Scope";
    const category = outOfScope
      ? OUT_OF_SCOPE_CATEGORY
      : (result.category || "General Feedback").trim();
    const summary = enforceWordLimit(result.summary || summarizeFeedbackDemo(newTicket.content, outOfScope), 20);

    let mergeSuggestion = null;
    if (
      result.mergeSuggestion &&
      result.mergeSuggestion.targetTicketId &&
      state.tickets[result.mergeSuggestion.targetTicketId] &&
      !isMergePairDismissed(newTicket.id, result.mergeSuggestion.targetTicketId)
    ) {
      mergeSuggestion = {
        targetTicketId: result.mergeSuggestion.targetTicketId,
        newTicketId: newTicket.id,
        reason: String(result.mergeSuggestion.reason || "Both tickets describe a closely related issue.").trim(),
        mergedSummary: enforceWordLimit(
          result.mergeSuggestion.mergedSummary || summary,
          20
        )
      };
    }

    return { category, summary, outOfScope, mergeSuggestion };
  }

  // =========================================================================
  // Demo Mode Synthesis (Zero-cost client-side Juno fallback)
  // =========================================================================
  const STOP_WORDS = new Set([
    "a", "an", "and", "are", "as", "at", "be", "because", "been", "being", "but",
    "by", "can", "could", "customer", "customers", "do", "does", "for", "from",
    "get", "had", "has", "have", "he", "her", "here", "his", "how", "i", "if",
    "in", "into", "is", "it", "its", "just", "like", "love", "make", "me", "more",
    "my", "need", "no", "not", "of", "on", "one", "only", "or", "our", "out",
    "please", "really", "report", "reports", "rocketship", "said", "says", "she",
    "should", "so", "some", "team", "that", "the", "their", "them", "there",
    "they", "this", "to", "too", "try", "up", "us", "user", "users", "very",
    "want", "was", "we", "were", "what", "when", "whenever", "where", "which",
    "while", "who", "will", "with", "without", "would", "you", "your", "also",
    "about", "after", "again", "all", "any", "awesome", "hitting", "hits"
  ]);

  const CONCEPT_SYNONYMS = {
    csv: "csv",
    export: "export",
    exports: "export",
    exported: "export",
    exporting: "export",
    download: "export",
    timeout: "timeout",
    timeouts: "timeout",
    times: "timeout",
    timing: "timeout",
    hangs: "timeout",
    hanging: "timeout",
    rows: "rows",
    row: "rows",
    large: "large",
    dataset: "rows",
    datasets: "rows",
    "10000": "rows",
    "10k": "rows",
    "15000": "rows",
    "15k": "rows",
    "20k": "rows",
    "50k": "rows",
    utc: "utc",
    timestamp: "timestamp",
    timestamps: "timestamp",
    timezone: "timestamp",
    timezones: "timestamp",
    local: "timestamp",
    safari: "safari",
    browser: "browser",
    silently: "silent_fail",
    silent: "silent_fail",
    fails: "fail",
    fail: "fail",
    failing: "fail",
    broken: "fail",
    button: "button",
    error: "error",
    sso: "sso",
    saml: "sso",
    okta: "sso",
    login: "auth",
    authentication: "auth",
    oauth: "auth",
    pro: "plan_tier",
    addon: "plan_tier",
    enterprise: "enterprise",
    renewal: "renewal",
    rbac: "permissions",
    role: "permissions",
    roles: "permissions",
    permission: "permissions",
    permissions: "permissions",
    readonly: "readonly",
    contractor: "contractor",
    contractors: "contractor",
    workflow: "workflow",
    workflows: "workflow",
    dashboard: "dashboard",
    dashboards: "dashboard",
    analytics: "analytics",
    payroll: "payroll",
    tax: "tax",
    gusto: "payroll",
    hr: "hr",
    notification: "notifications",
    notifications: "notifications",
    alert: "notifications",
    alerts: "notifications",
    webhook: "integrations",
    webhooks: "integrations",
    slack: "integrations",
    api: "integrations",
    mobile: "mobile",
    ios: "mobile",
    android: "mobile",
    billing: "billing",
    invoice: "billing",
    invoices: "billing",
    pricing: "billing",
    slow: "performance",
    latency: "performance",
    performance: "performance",
    loading: "performance",
    search: "search",
    filter: "search",
    filters: "search"
  };

  const OUT_OF_SCOPE_PATTERNS = [
    /\b(payroll|tax filing|gusto|w-2|hris|benefits admin|recruiting ats)\b/i,
    /\b(crypto|blockchain|nft|metaverse|bitcoin)\b/i,
    /\b(video conferencing|zoom clone|email client|social network)\b/i,
    /\b(coffee|espresso|flight booking|travel booking|grocery|food delivery)\b/i,
    /\b(full erp|accounting software|quickbooks replacement)\b/i
  ];

  const CATEGORY_RULES = [
    {
      name: "Data Exports",
      keywords: ["export", "csv", "timestamp", "utc", "safari", "rows", "timeout", "excel", "pdf"]
    },
    {
      name: "Access & Authentication",
      keywords: ["sso", "saml", "okta", "auth", "permissions", "readonly", "contractor", "mfa", "2fa", "login", "scim"]
    },
    {
      name: "Notifications & Alerts",
      keywords: ["notifications", "digest", "email alert", "pagerduty"]
    },
    {
      name: "Integrations & API",
      keywords: ["integrations", "zapier", "jira", "salesforce", "hubspot", "graphql", "rest"]
    },
    {
      name: "Billing & Pricing",
      keywords: ["billing", "seat", "subscription", "credit card", "po", "procurement"]
    },
    {
      name: "Mobile Experience",
      keywords: ["mobile", "iphone", "ipad", "responsive", "tablet"]
    },
    {
      name: "Performance & Reliability",
      keywords: ["performance", "crash", "crashes", "lag", "freeze", "uptime", "downtime"]
    },
    {
      name: "Dashboards & Workflows",
      keywords: ["dashboard", "workflow", "chart", "charts", "filter", "search", "analytics"]
    }
  ];

  function tokenizeConcepts(text) {
    const cleaned = text
      .toLowerCase()
      .replace(/read-only/g, "readonly")
      .replace(/add-on/g, "addon")
      .replace(/time\s*out/g, "timeout")
      .replace(/(\d+),(\d+)/g, "$1$2")
      .replace(/[^a-z0-9\s]/g, " ");

    const rawTokens = cleaned.split(/\s+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
    const concepts = new Set();

    for (const token of rawTokens) {
      const mapped = CONCEPT_SYNONYMS[token] || stemLight(token);
      if (mapped && !STOP_WORDS.has(mapped)) {
        concepts.add(mapped);
      }
    }
    return concepts;
  }

  function stemLight(word) {
    if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
    if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
    if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
    if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
    return word;
  }

  function computeSimilarity(textA, textB) {
    const setA = tokenizeConcepts(textA);
    const setB = tokenizeConcepts(textB);
    if (setA.size === 0 || setB.size === 0) return { score: 0, shared: [] };

    const shared = [];
    for (const token of setA) {
      if (setB.has(token)) shared.push(token);
    }

    const unionSize = new Set([...setA, ...setB]).size;
    const jaccard = shared.length / unionSize;
    const overlapCoeff = shared.length / Math.min(setA.size, setB.size);
    // Weighted blend favors catching concise tickets matching longer ones
    const score = jaccard * 0.5 + overlapCoeff * 0.5;
    return { score, shared };
  }

  function isOutOfScope(text) {
    return OUT_OF_SCOPE_PATTERNS.some((regex) => regex.test(text));
  }

  function detectCategoryDemo(text, outOfScope) {
    if (outOfScope) return OUT_OF_SCOPE_CATEGORY;

    const concepts = tokenizeConcepts(text);
    const lower = text.toLowerCase();

    // First score against known domain rules (prioritizing existing categories)
    let bestCategory = null;
    let bestScore = 0;

    for (const rule of CATEGORY_RULES) {
      let score = 0;
      for (const kw of rule.keywords) {
        if (concepts.has(kw) || lower.includes(kw)) {
          score += 1;
        }
      }
      // Small preference for categories already present in the brief
      const existsInBrief = state.categories.some((c) => c.name === rule.name);
      if (score > 0 && existsInBrief) score += 0.35;

      if (score > bestScore) {
        bestScore = score;
        bestCategory = rule.name;
      }
    }

    if (bestCategory && bestScore >= 1) {
      return bestCategory;
    }

    // Check similarity against any custom categories created during this session
    let bestExistingCat = null;
    let bestExistingScore = 0;
    for (const cat of state.categories) {
      if (cat.name === OUT_OF_SCOPE_CATEGORY) continue;
      const catText = `${cat.name} ${cat.items.map((i) => i.summary).join(" ")}`;
      const { score } = computeSimilarity(text, catText);
      if (score > bestExistingScore) {
        bestExistingScore = score;
        bestExistingCat = cat.name;
      }
    }
    if (bestExistingCat && bestExistingScore >= 0.25) {
      return bestExistingCat;
    }

    return "General Feedback";
  }

  function enforceWordLimit(sentence, maxWords) {
    let cleaned = String(sentence || "")
      .replace(/\s+/g, " ")
      .trim();
    // Keep only first sentence if multiple slipped in
    const firstSentenceMatch = cleaned.match(/^[^.!?]+[.!?]?/);
    if (firstSentenceMatch) {
      cleaned = firstSentenceMatch[0].trim();
    }
    const words = cleaned.split(" ").filter(Boolean);
    if (words.length > maxWords) {
      cleaned = words.slice(0, maxWords).join(" ").replace(/[,;:\-–—]+$/, "") + ".";
    }
    if (cleaned && !/[.!?]$/.test(cleaned)) {
      cleaned += ".";
    }
    return cleaned;
  }

  function summarizeFeedbackDemo(rawText, outOfScope) {
    let text = rawText.replace(/\s+/g, " ").trim();
    // Strip common conversational prefixes for a tighter PM brief bullet
    text = text.replace(
      /^(customer says|user reports that|users report that|customers say|we heard that|hi team,?|hey team,?|fyi:?\s*)/i,
      ""
    ).trim();

    if (outOfScope) {
      let req = text
        .replace(
          /^(prospect asked if|customer asked if|user asked if|can|could|would be awesome if you)\s+(rocketship\s+)?(can\s+|could\s+|would\s+)?/i,
          ""
        )
        .replace(/[?.!]+$/, "")
        .trim();
      if (req.length > 0) {
        req = req.charAt(0).toLowerCase() + req.slice(1);
      }
      const core = enforceWordLimit(req, 12).replace(/\.$/, "");
      return enforceWordLimit(`Out-of-scope request to ${core} falls outside RocketShip's product focus.`, 20);
    }

    if (text.length > 0) {
      text = text.charAt(0).toUpperCase() + text.slice(1);
    }

    return enforceWordLimit(text, 20);
  }

  function findSimilarTicketDemo(newTicket) {
    let bestMatch = null;

    for (const existing of Object.values(state.tickets)) {
      if (isMergePairDismissed(newTicket.id, existing.id)) continue;
      const { score, shared } = computeSimilarity(newTicket.content, existing.content);
      // Require meaningful conceptual overlap (at least 2 shared domain concepts or strong score)
      const isStrongMatch =
        (shared.length >= 2 && score >= 0.34) ||
        (shared.length >= 3 && score >= 0.26);

      if (isStrongMatch && (!bestMatch || score > bestMatch.score)) {
        bestMatch = { ticket: existing, score, shared };
      }
    }

    if (!bestMatch) return null;

    const target = bestMatch.ticket;
    const sharedReadable = bestMatch.shared
      .slice(0, 3)
      .map((s) => s.replace(/_/g, " "))
      .join(", ");

    // Find the existing bullet summary for the target ticket to craft a clean merged summary
    const existingBullet = findBulletContainingTicket(target.id);
    const totalCount = (target.originals ? target.originals.length : 1) + 1;
    let mergedSummary;

    if (existingBullet) {
      const base = existingBullet.item.summary.replace(/\.$/, "");
      const withCount = base.match(/\(\d+ reports?\)/i)
        ? base.replace(/\(\d+ reports?\)/i, `(${totalCount} reports)`)
        : `${base} (${totalCount} reports)`;
      mergedSummary = enforceWordLimit(withCount, 20);
    } else {
      mergedSummary = summarizeFeedbackDemo(newTicket.content, false);
    }

    return {
      targetTicketId: target.id,
      newTicketId: newTicket.id,
      reason: `Both ${target.id} and ${newTicket.id} report closely related feedback around ${sharedReadable}.`,
      mergedSummary
    };
  }

  async function analyzeWithDemo(newTicket) {
    // Brief natural pause so the refresh feels deliberate and visible
    await new Promise((resolve) => setTimeout(resolve, 350));

    const outOfScope = isOutOfScope(newTicket.content);
    const mergeSuggestion = findSimilarTicketDemo(newTicket);

    // If a merge target exists, place the new ticket in the same category as the target
    // so the user sees them side-by-side before deciding whether to merge
    let category;
    if (mergeSuggestion) {
      const matchLoc = findBulletContainingTicket(mergeSuggestion.targetTicketId);
      category = matchLoc ? matchLoc.category.name : detectCategoryDemo(newTicket.content, outOfScope);
    } else {
      category = detectCategoryDemo(newTicket.content, outOfScope);
    }

    const summary = summarizeFeedbackDemo(newTicket.content, outOfScope);
    return { category, summary, outOfScope, mergeSuggestion };
  }

  // =========================================================================
  // Brief & Merge Mutations
  // =========================================================================
  function findBulletContainingTicket(ticketId) {
    for (const category of state.categories) {
      for (let i = 0; i < category.items.length; i++) {
        if (category.items[i].ticketIds.includes(ticketId)) {
          return { category, item: category.items[i], index: i };
        }
      }
    }
    return null;
  }

  function insertFeedbackIntoBrief(newTicket, analysis) {
    // Store the new ticket with its verbatim original record
    state.tickets[newTicket.id] = {
      id: newTicket.id,
      source: newTicket.source,
      content: newTicket.content,
      originals: [
        {
          id: newTicket.id,
          source: newTicket.source,
          content: newTicket.content
        }
      ]
    };

    let targetCategory = state.categories.find(
      (c) => c.name.toLowerCase() === analysis.category.toLowerCase()
    );

    let createdNewCategory = false;
    if (!targetCategory) {
      targetCategory = { name: analysis.category, items: [] };
      createdNewCategory = true;

      // Always keep "Out of Scope / Needs Review" as the final section
      const oosIdx = state.categories.findIndex((c) => c.name === OUT_OF_SCOPE_CATEGORY);
      if (oosIdx !== -1 && analysis.category !== OUT_OF_SCOPE_CATEGORY) {
        state.categories.splice(oosIdx, 0, targetCategory);
      } else {
        state.categories.push(targetCategory);
      }
    }

    const newBullet = {
      id: `b-${state.nextBulletNum++}`,
      summary: analysis.summary,
      ticketIds: [newTicket.id],
      outOfScope: analysis.outOfScope
    };
    targetCategory.items.push(newBullet);

    state.lastUpdatedTicketId = newTicket.id;
    state.lastAddedCategory = createdNewCategory ? targetCategory.name : null;
    state.pendingMerge = analysis.mergeSuggestion || null;

    saveState();
  }

  function formatMergedDescription(originals) {
    const header = `Merged Ticket Record (${originals.length} original reports)`;
    const entries = originals.map(
      (orig) => `[${orig.id} · ${orig.source}]\n${orig.content}`
    );
    return `${header}\n\n${entries.join("\n\n")}`;
  }

  function verifyMergeProvenance(combinedOriginals, mergedContent) {
    if (!Array.isArray(combinedOriginals) || combinedOriginals.length < 2) {
      return { ok: false, reason: "Merge must preserve at least two original ticket records." };
    }
    for (const orig of combinedOriginals) {
      if (!mergedContent.includes(orig.content)) {
        return {
          ok: false,
          reason: `Provenance verification failed: verbatim content of ${orig.id} was missing from merged record.`
        };
      }
    }
    return { ok: true };
  }

  function performTicketMerge(sourceTicketId, targetTicketId, mergedSummary) {
    const targetTicket = state.tickets[targetTicketId];
    const sourceTicket = state.tickets[sourceTicketId];
    if (!targetTicket || !sourceTicket) {
      return {
        merged: false,
        reason: `Cannot merge: ${!sourceTicket ? sourceTicketId : targetTicketId} no longer exists in the brief.`
      };
    }
    if (targetTicket.id === sourceTicket.id) {
      return { merged: false, reason: "Cannot merge a ticket into itself." };
    }

    // Preserve verbatim record of every original ticket inside the target ticket's description
    const targetOriginals = Array.isArray(targetTicket.originals) && targetTicket.originals.length
      ? targetTicket.originals
      : [{ id: targetTicket.id, source: targetTicket.source, content: targetTicket.content }];

    const sourceOriginals = Array.isArray(sourceTicket.originals) && sourceTicket.originals.length
      ? sourceTicket.originals
      : [{ id: sourceTicket.id, source: sourceTicket.source, content: sourceTicket.content }];

    const combinedOriginals = [...targetOriginals, ...sourceOriginals];
    const nextMergedContent = formatMergedDescription(combinedOriginals);

    // PRD 06 Verification gate: 100% verbatim provenance check before state mutation
    const provenanceCheck = verifyMergeProvenance(combinedOriginals, nextMergedContent);
    if (!provenanceCheck.ok) {
      return { merged: false, reason: provenanceCheck.reason };
    }

    targetTicket.originals = combinedOriginals;
    targetTicket.content = nextMergedContent;

    // Consolidate sources label cleanly
    const uniqueSources = [...new Set(combinedOriginals.map((o) => o.source))];
    targetTicket.source =
      uniqueSources.length === 1
        ? `${uniqueSources[0]} (Merged)`
        : `Merged · ${uniqueSources.length} channels`;

    // Remove the source ticket's standalone bullet (and remove empty category if needed)
    for (let cIdx = state.categories.length - 1; cIdx >= 0; cIdx--) {
      const cat = state.categories[cIdx];
      cat.items = cat.items.filter((item) => {
        if (item.ticketIds.length === 1 && item.ticketIds[0] === sourceTicket.id) {
          return false;
        }
        item.ticketIds = item.ticketIds.filter((id) => id !== sourceTicket.id);
        return item.ticketIds.length > 0;
      });
      if (cat.items.length === 0 && cat.name !== OUT_OF_SCOPE_CATEGORY) {
        state.categories.splice(cIdx, 1);
      }
    }

    // Update target ticket's bullet summary with the merged summary
    const targetLoc = findBulletContainingTicket(targetTicket.id);
    if (targetLoc && mergedSummary) {
      targetLoc.item.summary = enforceWordLimit(mergedSummary, 20);
    }

    // Delete standalone source ticket record (its full verbatim text now lives inside targetTicket)
    delete state.tickets[sourceTicket.id];

    if (
      state.pendingMerge &&
      (state.pendingMerge.newTicketId === sourceTicket.id ||
        state.pendingMerge.targetTicketId === sourceTicket.id)
    ) {
      state.pendingMerge = null;
    }

    state.lastUpdatedTicketId = targetTicket.id;
    state.lastAddedCategory = null;
    saveState();
    renderAll();

    // Immediately open the merged ticket in the side pane so the PM can verify the preserved originals
    openTicketPane(targetTicket.id);
    setComposerStatus(
      `Merged ${sourceTicket.id} into ${targetTicket.id}. All ${combinedOriginals.length} original reports are preserved verbatim in ${targetTicket.id}'s description.`,
      true
    );

    return {
      merged: true,
      mergedFrom: sourceTicket.id,
      mergedInto: targetTicket.id,
      preservedOriginals: combinedOriginals.length
    };
  }

  function executePendingMerge() {
    const merge = state.pendingMerge;
    if (!merge) return;

    const result = performTicketMerge(merge.newTicketId, merge.targetTicketId, merge.mergedSummary);
    if (!result.merged) {
      state.pendingMerge = null;
      saveState();
      renderAll();
      showAlert(result.reason);
    }
  }

  function dismissPendingMerge() {
    if (!state.pendingMerge) return;
    const { newTicketId, targetTicketId } = state.pendingMerge;
    recordDismissedMergePair(newTicketId, targetTicketId);
    state.pendingMerge = null;
    saveState();
    renderMergeBanner();
    setComposerStatus(
      `Kept ${newTicketId} and ${targetTicketId} as separate tickets.`,
      false
    );
  }

  // =========================================================================
  // Rendering
  // =========================================================================
  function renderBrief() {
    briefSectionsEl.innerHTML = "";

    for (const category of state.categories) {
      if (category.items.length === 0) continue;

      const section = document.createElement("section");
      const heading = document.createElement("h3");
      heading.textContent = category.name;

      if (state.lastAddedCategory && state.lastAddedCategory === category.name) {
        const newTag = document.createElement("span");
        newTag.className = "category-new-tag";
        newTag.textContent = "New category";
        heading.appendChild(newTag);
      }

      const ul = document.createElement("ul");

      for (const item of category.items) {
        const li = document.createElement("li");
        if (state.lastUpdatedTicketId && item.ticketIds.includes(state.lastUpdatedTicketId)) {
          li.classList.add("just-updated");
        }

        li.appendChild(document.createTextNode(`${item.summary} `));

        const citeWrap = document.createElement("span");
        citeWrap.className = "citation-group";
        citeWrap.appendChild(document.createTextNode("("));

        item.ticketIds.forEach((tid, idx) => {
          if (idx > 0) {
            citeWrap.appendChild(document.createTextNode(", "));
          }
          const link = document.createElement("a");
          link.href = `#ticket-${tid}`;
          link.className = "citation";
          link.dataset.ticketId = tid;
          link.textContent = tid;
          if (activeTicketId === tid) {
            link.classList.add("active");
          }
          link.addEventListener("click", (event) => {
            event.preventDefault();
            openTicketPane(tid);
          });
          citeWrap.appendChild(link);

          const ticket = state.tickets[tid];
          if (ticket && Array.isArray(ticket.originals) && ticket.originals.length > 1) {
            const mergedPill = document.createElement("span");
            mergedPill.className = "merged-pill";
            mergedPill.textContent = `Merged · ${ticket.originals.length}`;
            mergedPill.title = `Contains ${ticket.originals.length} original tickets: ${ticket.originals.map((o) => o.id).join(", ")}`;
            citeWrap.appendChild(mergedPill);
          }
        });

        citeWrap.appendChild(document.createTextNode(")"));
        li.appendChild(citeWrap);

        if (item.outOfScope) {
          const oos = document.createElement("span");
          oos.className = "out-of-scope";
          oos.textContent = "[Suggested: Out of Scope]";
          li.appendChild(oos);
        }

        ul.appendChild(li);
      }

      section.appendChild(heading);
      section.appendChild(ul);
      briefSectionsEl.appendChild(section);
    }

    const totalTickets = Object.keys(state.tickets).length;
    const totalOriginals = Object.values(state.tickets).reduce(
      (sum, t) => sum + (Array.isArray(t.originals) ? t.originals.length : 1),
      0
    );
    const activeCategories = state.categories.filter((c) => c.items.length > 0).length;

    const mergedNote =
      totalOriginals > totalTickets ? ` (${totalOriginals} total reports)` : "";
    briefStatsEl.textContent = `${totalTickets} ticket${totalTickets === 1 ? "" : "s"}${mergedNote} · ${activeCategories} categories`;
  }

  function renderMergeBanner() {
    const merge = state.pendingMerge;
    if (!merge || !state.tickets[merge.targetTicketId] || !state.tickets[merge.newTicketId]) {
      mergeBanner.hidden = true;
      return;
    }

    mergePairEl.textContent = `${merge.newTicketId} → ${merge.targetTicketId}`;
    mergeReasonEl.textContent = merge.reason;
    mergeSummaryPreviewEl.textContent = merge.mergedSummary;
    mergeTargetIdEl.textContent = merge.targetTicketId;
    mergeBanner.hidden = false;
  }

  function renderAll() {
    renderBrief();
    renderMergeBanner();
    updateNextIdBadge();
    updateModeIndicator();
  }

  // =========================================================================
  // Side Pane Ticket Viewer
  // =========================================================================
  function openTicketPane(ticketId) {
    const ticket = state.tickets[ticketId];
    if (!ticket) return;

    activeTicketId = ticketId;
    paneId.textContent = ticket.id;
    paneSource.textContent = ticket.source;
    paneBody.textContent = ticket.content;

    const isMerged = Array.isArray(ticket.originals) && ticket.originals.length > 1;
    if (isMerged) {
      paneMergedBadge.textContent = `Merged · ${ticket.originals.length} originals`;
      paneMergedBadge.hidden = false;
      paneLabel.textContent = "Merged Description (Original Records Preserved)";
    } else {
      paneMergedBadge.hidden = true;
      paneLabel.textContent = "Original Ticket Content";
    }

    document.querySelectorAll(".citation").forEach((link) => {
      link.classList.toggle("active", link.dataset.ticketId === ticketId);
    });

    pane.classList.add("open");
    pane.setAttribute("aria-hidden", "false");
  }

  function closeTicketPane() {
    activeTicketId = null;
    pane.classList.remove("open");
    pane.setAttribute("aria-hidden", "true");
    document.querySelectorAll(".citation").forEach((link) => link.classList.remove("active"));
  }

  // =========================================================================
  // Alerts & Status Helpers
  // =========================================================================
  function setComposerStatus(message, isSuccess) {
    composerStatus.textContent = message;
    composerStatus.classList.toggle("success", Boolean(isSuccess));
  }

  function showAlert(message, fallbackAction) {
    alertText.textContent = message;
    alertActions.innerHTML = "";

    if (fallbackAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "secondary-btn small";
      btn.textContent = fallbackAction.label;
      btn.addEventListener("click", () => {
        hideAlert();
        fallbackAction.onClick();
      });
      alertActions.appendChild(btn);
    }

    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "ghost-btn";
    dismiss.textContent = "Dismiss";
    dismiss.addEventListener("click", hideAlert);
    alertActions.appendChild(dismiss);

    alertBanner.hidden = false;
  }

  function hideAlert() {
    alertBanner.hidden = true;
    alertText.textContent = "";
    alertActions.innerHTML = "";
  }

  function setLoading(loading) {
    submitBtn.disabled = loading;
    submitBtn.classList.toggle("loading", loading);
    const labelText = loading
      ? isLiveMode()
        ? "Refreshing via Gemini..."
        : "Refreshing Brief..."
      : "Add & Refresh Brief";
    submitBtn.querySelector(".btn-label").textContent = labelText;
    submitBtn.setAttribute("aria-label", labelText);
  }

  // =========================================================================
  // Submit Flow
  // =========================================================================
  async function draftSkillIngestion(source, content, forceDemo) {
    const validSources = Array.from(sourceSelect.options).map((o) => o.value);
    const normalizedSource = validSources.includes(source) ? source : "Support Ticket";
    const useLive = isLiveMode() && !forceDemo;
    const tentativeId = peekNextTicketId(normalizedSource);
    const candidateTicket = { id: tentativeId, source: normalizedSource, content };

    const analysis = useLive
      ? await analyzeWithGemini(candidateTicket)
      : await analyzeWithDemo(candidateTicket);

    return {
      tentativeId,
      source: normalizedSource,
      content,
      analysis,
      modeUsed: useLive ? "Gemini Live" : "Demo Mode"
    };
  }

  function commitDraftedFeedback(draft) {
    const committedId = allocateTicketId(draft.source);
    const committedTicket = {
      id: committedId,
      source: draft.source,
      content: draft.content
    };
    const analysis = {
      ...draft.analysis,
      mergeSuggestion: draft.analysis.mergeSuggestion
        ? { ...draft.analysis.mergeSuggestion, newTicketId: committedId }
        : null
    };

    insertFeedbackIntoBrief(committedTicket, analysis);
    renderAll();

    return {
      ticket: committedTicket,
      analysis,
      modeUsed: draft.modeUsed || (isLiveMode() ? "Gemini Live" : "Demo Mode")
    };
  }

  async function runSkillIngestion(source, content, forceDemo) {
    const draft = await draftSkillIngestion(source, content, forceDemo);
    return commitDraftedFeedback(draft);
  }

  async function processNewFeedback(source, content, forceDemo) {
    hideAlert();
    setLoading(true);
    setComposerStatus("Creating ticket and running Juno's Module 1 skill...", false);

    try {
      const { ticket: committedTicket, analysis, modeUsed } = await runSkillIngestion(
        source,
        content,
        forceDemo
      );

      contentInput.value = "";
      const mergeHint = analysis.mergeSuggestion
        ? ` Similar to ${analysis.mergeSuggestion.targetTicketId} — review merge suggestion below.`
        : "";
      setComposerStatus(
        `Added ${committedTicket.id} under "${analysis.category}" (${modeUsed}).${mergeHint}`,
        true
      );
    } catch (err) {
      setComposerStatus("", false);
      showAlert(
        `${err.message || "Could not reach Gemini."} Your draft is still in the box.`,
        {
          label: "Run in Demo Mode instead",
          onClick: () => processNewFeedback(source, content, true)
        }
      );
    } finally {
      setLoading(false);
    }
  }

  function setComposerExpanded(expanded) {
    if (!composerCard || !composerToggleBtn || !composerBody) return;
    composerCard.classList.toggle("expanded", expanded);
    composerToggleBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
    composerBody.hidden = !expanded;
    if (expanded) {
      contentInput.focus();
    }
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  if (composerToggleBtn) {
    composerToggleBtn.addEventListener("click", () => {
      const isExpanded = composerToggleBtn.getAttribute("aria-expanded") === "true";
      setComposerExpanded(!isExpanded);
    });
  }

  sourceSelect.addEventListener("change", updateNextIdBadge);

  feedbackForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const content = contentInput.value.trim();
    if (!content) return;
    processNewFeedback(sourceSelect.value, content, false);
  });

  mergeAcceptBtn.addEventListener("click", executePendingMerge);
  mergeDismissBtn.addEventListener("click", dismissPendingMerge);

  paneCloseBtn.addEventListener("click", closeTicketPane);

  modeBtn.addEventListener("click", openGeminiModal);
  modalCloseBtn.addEventListener("click", closeGeminiModal);
  fetchModelsBtn.addEventListener("click", fetchAvailableGeminiModels);
  modalBackdrop.addEventListener("click", (event) => {
    if (event.target === modalBackdrop) closeGeminiModal();
  });

  geminiConfigForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const key = geminiApiKeyInput.value.trim();
    const model = geminiModelSelect.value;
    if (key) {
      sessionStorage.setItem(STORAGE_KEY_GEMINI_KEY, key);
      sessionStorage.setItem(STORAGE_KEY_GEMINI_MODEL, model);
      setComposerStatus(`Gemini Live enabled (${model}) for this browser tab.`, true);
    } else {
      sessionStorage.removeItem(STORAGE_KEY_GEMINI_KEY);
      setComposerStatus("Switched to Demo Mode.", false);
    }
    updateModeIndicator();
    closeGeminiModal();
  });

  geminiClearBtn.addEventListener("click", () => {
    sessionStorage.removeItem(STORAGE_KEY_GEMINI_KEY);
    geminiApiKeyInput.value = "";
    updateModeIndicator();
    closeGeminiModal();
    setComposerStatus("Switched to Demo Mode (no API calls).", false);
  });

  resetBtn.addEventListener("click", () => {
    state = cloneInitialState();
    saveState();
    hideAlert();
    closeTicketPane();
    sourceSelect.selectedIndex = 0;
    contentInput.value = "";
    setComposerStatus("Brief reset to the original 7 RocketShip tickets.", false);
    renderAll();
    window.dispatchEvent(new CustomEvent("juno:reset"));
  });

  // =========================================================================
  // Public Bridge for Module 3 Agentic Conduit (juno-agent.js)
  // =========================================================================
  window.JunoBriefAPI = {
    getGeminiKey,
    getGeminiModel,
    isLiveMode,
    openGeminiModal,
    openTicketPane,
    closeTicketPane,
    getSyncedAt() {
      return lastSyncedAt;
    },
    getValidSources() {
      return Array.from(sourceSelect.options).map((o) => o.value);
    },
    getDismissedMergePairs() {
      return loadDismissedMerges();
    },
    isMergePairDismissed,
    recordDismissedMergePair,
    getBriefSnapshot() {
      return {
        syncedAt: lastSyncedAt,
        categories: state.categories.map((cat) => ({
          name: cat.name,
          items: cat.items.map((item) => ({
            id: item.id,
            summary: item.summary,
            ticketIds: [...item.ticketIds],
            outOfScope: Boolean(item.outOfScope)
          }))
        })),
        ticketCount: Object.keys(state.tickets).length,
        totalOriginalReports: Object.values(state.tickets).reduce(
          (sum, t) => sum + (Array.isArray(t.originals) ? t.originals.length : 1),
          0
        ),
        pendingMerge: state.pendingMerge ? { ...state.pendingMerge } : null
      };
    },
    getAllTickets() {
      return Object.values(state.tickets).map((t) => ({
        id: t.id,
        source: t.source,
        content: t.content,
        originals: Array.isArray(t.originals) ? t.originals.map((o) => ({ ...o })) : []
      }));
    },
    getTicket(ticketId) {
      if (!ticketId) return null;
      const key = Object.keys(state.tickets).find(
        (k) => k.toLowerCase() === String(ticketId).trim().toLowerCase()
      );
      if (!key) return null;
      const t = state.tickets[key];
      return {
        id: t.id,
        source: t.source,
        content: t.content,
        originals: Array.isArray(t.originals) ? t.originals.map((o) => ({ ...o })) : []
      };
    },
    async draftBriefEntry(source, content, forceDemo) {
      return draftSkillIngestion(source, content, Boolean(forceDemo));
    },
    commitBriefEntry(draft) {
      const result = commitDraftedFeedback(draft);
      setComposerStatus(
        `Juno Agent committed ${result.ticket.id} under "${result.analysis.category}" (${result.modeUsed}).`,
        true
      );
      return result;
    },
    proposeTicketMerge(sourceTicketId, targetTicketId, reason, mergedSummary) {
      const sourceTicket = this.getTicket(sourceTicketId);
      const targetTicket = this.getTicket(targetTicketId);
      if (!sourceTicket || !targetTicket) {
        return {
          proposed: false,
          reason: `Could not find ${!sourceTicket ? sourceTicketId : targetTicketId} in the current brief.`
        };
      }
      if (sourceTicket.id === targetTicket.id) {
        return { proposed: false, reason: "Cannot propose merging a ticket with itself." };
      }
      if (isMergePairDismissed(sourceTicket.id, targetTicket.id)) {
        return {
          proposed: false,
          humanLocked: true,
          reason: `Human PM previously chose to keep ${sourceTicket.id} and ${targetTicket.id} separate (locked for 90 days).`
        };
      }
      const targetLoc = findBulletContainingTicket(targetTicket.id);
      const fallbackSummary = targetLoc ? targetLoc.item.summary : targetTicket.content;
      const proposal = {
        newTicketId: sourceTicket.id,
        targetTicketId: targetTicket.id,
        reason: String(reason || `Both ${sourceTicket.id} and ${targetTicket.id} report closely related feedback.`).trim(),
        mergedSummary: enforceWordLimit(mergedSummary || fallbackSummary, 20)
      };
      state.pendingMerge = proposal;
      saveState();
      renderMergeBanner();
      return { proposed: true, proposal };
    },
    executeTicketMerge(sourceTicketId, targetTicketId, mergedSummary) {
      const s = this.getTicket(sourceTicketId);
      const t = this.getTicket(targetTicketId);
      if (!s || !t) {
        return {
          merged: false,
          reason: `Could not find ${!s ? sourceTicketId : targetTicketId} in the current brief.`
        };
      }
      return performTicketMerge(s.id, t.id, mergedSummary);
    },
    dismissTicketMerge(sourceTicketId, targetTicketId) {
      recordDismissedMergePair(sourceTicketId, targetTicketId);
      if (
        state.pendingMerge &&
        ((state.pendingMerge.newTicketId === sourceTicketId &&
          state.pendingMerge.targetTicketId === targetTicketId) ||
          (state.pendingMerge.newTicketId === targetTicketId &&
            state.pendingMerge.targetTicketId === sourceTicketId))
      ) {
        state.pendingMerge = null;
        saveState();
        renderMergeBanner();
      }
      setComposerStatus(
        `Kept ${sourceTicketId} and ${targetTicketId} as separate tickets.`,
        false
      );
      return { dismissed: true, sourceTicketId, targetTicketId };
    }
  };

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!modalBackdrop.hidden) {
        closeGeminiModal();
      } else if (pane.classList.contains("open")) {
        closeTicketPane();
      }
    }
  });

  // Initial render
  renderAll();
})();
