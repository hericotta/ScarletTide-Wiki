# Translation Methodology

The end-to-end method implemented by the seven ZeroERA skills and the build scripts. Every stage names its artifact so a future agent can resume.

## Pipeline

```
Chinese Source Discovery        source TextMap + game tables
        ↓
Game Context Retrieval          data/localization/intelligence/source-context/index.json
        ↓
Existing Translation Memory     data/localization/intelligence/translation-memory/*.jsonl
        ↓
Semantic Interpretation         zeroera-translation-intelligence (context brief)
        ↓
Terminology Resolution          data/localization/intelligence/terminology + Crowdin glossary 749823
        ↓
Locale-Specific Translation     zeroera-vietnamese-localization / zeroera-multilingual-localization
        ↓
Mechanical Accuracy Review      zeroera-game-mechanics-writing (numbers, conditions, targets)
        ↓
Linguistic Quality Review       zeroera-<locale> profile
        ↓
Technical LQA                   zeroera-localization-lqa (TECH-001…009)
        ↓
Candidate Translation Storage   data/localization/candidates/<locale>/
        ↓
Human Review / Approval         zeroera-translation-review → owner-authorized Crowdin step
        ↓
Crowdin Delivery                existing workflow only; never auto-approve
```

## Candidate record (required fields)

Every candidate stores: sourceKey, source string id (when known, never invented), original Chinese, target language, candidate text, context references, TM match origins, terminology decisions, model/agent version, skill versions, LQA results per layer, confidence, review status, and revision history entries `{revision, at, by, decision, reason}`.

## Batching

- Deterministic boundaries by content category and stable key order (character/profile, skills, equipment, items, buffs, enemies, drops, recipes, story, UI, system, tutorials, events, achievements, other).
- Each batch records its source-key checksum so completed work can be verified and resumed.
- Batch state file per locale: `data/localization/candidates/<locale>/manifest.json` with `{batchId, keys, checksum, status, completedAt}`.
- Failed batches are retried independently; a batch never overwrites another's keys.

## Evidence hierarchy

1. Live Crowdin API (source of truth for project state/approvals).
2. Committed XLIFF/exports (snapshot evidence, may be older).
3. Normalized game data (context).
4. Authored style rules (guidance, `verified:false` until native review).

Never merge counts from different levels without labeling them (see `docs/localization/intelligence/inventory-and-coverage.md`).

## Translation states

`untranslated` · `machine-candidate` · `human-reviewed candidate` · `crowdin-translation` · `crowdin-approved` · `legacy-secondary` · `tm-match` · `rejected`. An exported non-empty file is not proof of translation; states come from the evidence, not file presence.

## Progress and resumability

`docs/localization/retranslation/progress-report.md` records per-locale counts and the last completed batch. On interruption, resume from the manifest checksum, never by re-translating completed keys.

## Quality gates

- LQA bands (<80 reject, 80–89 revise, 90–94 review, ≥95 high quality) with critical-failure override.
- Review confidence + escalation.
- Owner authorization before any Crowdin approval/import write.

## Current execution status

The methodology is implemented as skills + datasets; full retranslation for all 11 locales is an ongoing batch process (see progress report). Seeded candidates exist for every enabled locale; they are not complete coverage.
