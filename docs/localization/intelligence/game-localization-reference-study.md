# Game Localization Reference Study — Genshin Impact & Honkai: Star Rail

Method: study of public, legitimately accessible terminology indexes, glossaries and localization analyses. **No proprietary game text is copied into ZeroERA translations**; only methodology and short terminology pairs are referenced. Every adopted principle below cites what was actually observed, and marks whether it is universally transferable or locale-specific.

Sources consulted (2026-12-10):
- HoYoverse Universe Index terminology template (zh/en/ja/ko term pairs, e.g. 星神 → Aeon → 星神 (aiōn) → 에이언즈).
- Public community glossary (HSR zh/en term list: 命途 Path, 光锥 Light Cone, 星魂 Eidolon, 行迹 Traces, 遗器 Relics, 跃迁 Warp, 星琼 Stellar Jade).
- Public HSR glossary/FAQ pages (combat terms: Trace, Eidolon, Path).
- Game-localization methodology analysis (glossary construction, cultural adaptation; HSR Japanese example 星穹鉄道 choosing kanji over katakana).
- Vietnamese HSR localization presence (official Vietnamese text option exists in the PC/mobile client, as documented by community guides).

## Comparative matrix

| Dimension | Genshin Impact | Honkai: Star Rail | ZeroERA adaptation |
| --- | --- | --- | --- |
| Skill descriptions | Named ability + imperative effect clauses; numbers always attached to the stat they scale from | Similar, but more system-word heavy (Energy, Toughness, Break) | One sentence pattern per surface; numbers attached (`75% Tấn Công`), conditions before effect (`zeroera-game-mechanics-writing`) |
| Conditional sentences | "When/If …" front-loaded, then effect | Distinct vocabulary for trigger types (on hit, at turn start) | Keep source trigger order; never reverse; enumerate trigger → target → effect |
| Combat terminology | Elemental/weapon families with fixed official terms | Path/Eidolon/Trace system terms | ZeroERA glossary from source enums (AttrType*, EquipPosition*, SkillType*) + observed EN phrases |
| Buff/debuff wording | Buff name + duration + stack rule | Same, often with "for N turn(s)" | Name, duration, stacks, refresh rule explicit; attribute ids via registry |
| Numerical descriptions | Percentages relative to ATK/DEF/HP; flat values with units | Percentages + break/energy units | Digit-sequence preservation is a critical QA rule (TECH-002) |
| Narrative tone | Character-voice specific; pronouns vary by speaker | Similar with Path narrative register | Per-character voice, not one global register (VI corpus mixes pronouns by design) |
| UI terminology | Short Title Case labels | Short labels with system nouns | Locale-specific: no English Title Case in fr/it/pt; German noun capitalization; CJK full-width punctuation |

## Adopted principles (with evidence status)

| # | Principle | Game/locale | Source category | Why it works | ZeroERA adaptation | Applicability |
| --- | --- | --- | --- | --- | --- | --- |
| P1 | One canonical term per concept per locale, indexed multi-lingually | HSR (zh/en/ja/ko index) | Terminology | Players map mechanics to a stable word | `terminology/zeroera-terms.json` + governance skill; Crowdin glossary authoritative | Universal |
| P2 | Keep the numeric expression glued to its referent ("125% ATK", not "125%") | Genshin/HSR descriptions | Mechanics | Prevents ambiguity in damage formulas | SEM rules + TECH-002; reject candidates that detach numbers | Universal |
| P3 | Condition before effect, in source order | Both | Conditional mechanics | Preserves causal reading | Explicit workflow step in mechanics skill | Universal |
| P4 | Character voice overrides global pronouns | Both narrative layers | Narrative tone | Characters sound distinct | VI-R03: choose address terms per relationship, not corpus frequency | Universal |
| P5 | Cultural adaptation at the naming layer, fidelity at the mechanics layer | HSR JA 星穹鉄道 example | Adaptation | Familiar cultural framing + precise rules | Adapt proper nouns per locale profile; never adapt numbers/mechanics | Universal, with locale decisions |
| P6 | Percentages, flat values and durations follow locale typography (comma vs dot decimals; % spacing) | Locale-specific official texts | Formatting | Native readers parse numbers instantly | Locale profiles `numerals` field | Locale-specific |
| P7 | Keep Chinese full-width punctuation out of Latin-script targets | Both official locals | Typography | Mixed punctuation reads as unfinished MT | LQA TECH checks + locale profiles | Locale-specific |
| P8 | Do not translate internal placeholders or tags | Both | Technical | Breaks runtime formatting | TECH-001/TECH-006 critical rules | Universal |
| P9 | Glossary entries are per-context, not per-word | Genshin/HSR multi-sense terms (e.g. 攻击) | Terminology | Same word means stat vs action vs ability name | Context restrictions in terminology governance | Universal |
| P10 | Approve only after independent review; workflow approval ≠ correctness | Observed via ZeroERA VI defects (13) | Process | Approval is a record, not a proof | Review skill + owner-authorized approval only | Universal |

## Not transferable to ZeroERA

- HoYoverse gacha/monetization vocabulary (Warp, Stellar Jade, Trailblaze Power) has no ZeroERA equivalent; do not force-map.
- Their element systems (7 elements) differ from ZeroERA's unverified element ids; use the attribute registry fallback policy instead of borrowing names.
- Path/Eidolon systems are HSR-specific; ZeroERA's Tidemark/subcard system needs its own glossary.

## Honest limits

- No official HoYoverse style guide is public; the principles above are inferred from terminology indexes and analyzed examples, not from the developers' internal guidelines.
- Vietnamese-specific HoYoverse conventions could not be verified from official documentation here; VI guidance relies on ZeroERA's own corpus first.
