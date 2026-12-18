# Juno PM, by Andrew Tomlinson

> Juno is an AI Associate PM assistant for RocketShip Product Managers that synthesizes scattered customer and internal feedback into concise, citation-backed product briefs and human-confirmed duplicate merges.

_Andrew Tomlinson · Dec 01-17 Weeknights · December 17, 2026_

This repo is my final project for the **AI Product Management Certification**. Each module's artifact lives in its own folder, and all five feed into the Module 6 final presentation.

---

## Module artifacts

### M1 · Save a Prompt as a Reusable Skill
- **Skill file**, [`01-prompting/skill-file.md`](01-prompting/skill-file.md)

### M2 · Prototype the Idea Worth Building
- **Prototype**, [`02-prototype/prototype.md`](02-prototype/prototype.md). Live build at [atomnet.github.io/juno-pm/02-prototype/](https://atomnet.github.io/juno-pm/02-prototype/) demonstrating feedback ingestion, brief synthesis, merge suggestions, agent chat, and the harness debug inspector.

### M3 · Write an AI PRD Engineers Can Build from
- **AI PRD**, [`03-harness-prd/prd.md`](03-harness-prd/prd.md)

### M4 · Decide When an Agent Acts on Its Own
- **Agent plan, control panel settings, and test cases**, [`04-agentic-workflows/agent-control-panel.md`](04-agentic-workflows/agent-control-panel.md) (and post-tightening re-run results in [`04-agentic-workflows/agent-control-panel-rerun.md`](04-agentic-workflows/agent-control-panel-rerun.md)). From the two Module 4 labs.

### M5 · Write the Rubric That Scores AI Output
- **Human eval rubric**, [`05-evals/human-rubric.md`](05-evals/human-rubric.md). From the Module 5 lab.

### M6 · Prove the AI Feature Is Worth Keeping
- **Final presentation**, [`final-presentation.html`](final-presentation.html). Live view at [atomnet.github.io/juno-pm/final-presentation.html](https://atomnet.github.io/juno-pm/final-presentation.html) (built in the **Final Project Deliverables Builder** from the artifacts above).

---

## Repo structure

```
juno-pm/
├── README.md                          ← this overview
├── final-presentation.html            ← M6: final presentation, from the builder
├── 01-prompting/
│   └── skill-file.md                  ← M1: Juno's skill file (Role/Task/Constraints/Format)
├── 02-prototype/
│   └── prototype.md                   ← M2: prototype link + what it demonstrates
├── 03-harness-prd/
│   └── prd.md                         ← M3: AI PRD specifying all six harness surfaces
├── 04-agentic-workflows/
│   ├── agent-control-panel.md         ← M4: agent plan, control panel, and initial test cases
│   └── agent-control-panel-rerun.md   ← M4: post-tightening verification re-run
└── 05-evals/
    └── human-rubric.md                ← M5: human eval rubric
```

---

_Certification submission, AI Product Management Certification._
