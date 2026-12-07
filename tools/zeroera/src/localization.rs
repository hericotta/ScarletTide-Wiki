use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::hashing::hash_bytes;
use crate::js::js_string;
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs;
use std::path::Path;

const SOURCE_DIR: &str = "data/source";
const SECONDARY_DIR: &str = "data/secondary";
const ZH_FILE: &str = "StringCn_zh-Hans.textmap.json";
const XLIFF_FILE: &str = "Thủy Triều Đỏ_ ZeroERA_vi.xliff";
const SECONDARY_VI_FILE: &str = "game_items_vi.json";
const SECONDARY_EN_FILE: &str = "game_items.json";
const LEGACY_VI_FILE: &str = "legacy-dist-v30/StringVi_Master.json";
const ITEM_FILE: &str = "ZeroERA_Items_Original_zh-Hans.json";
const HERO_FILE: &str = "data/source/game-tables/ScarletTide-ZeroEra-GameTables/Hero.json";
const STORY_OUTPUT: &str = "data/normalized/story.json";
const LOCALIZATION_OUTPUT: &str = "data/normalized/localization.json";

const VI_CORRECTIONS: [(&str, &str); 2] = [("Lưu Phong", "Liufeng"), ("Yongzhou", "Oday")];

#[derive(Debug, Clone)]
pub struct LocalizationOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

#[derive(Default)]
struct XliffStats {
    units: usize,
    raw_resnames: usize,
    quoted_resnames: usize,
    normalized_keys: usize,
    matched_keys: usize,
    context_keys: usize,
    whitespace_only_keys: usize,
    duplicate_keys: usize,
    duplicate_extra_units: usize,
    conflicts: usize,
    states: BTreeMap<String, usize>,
    target_equals_source: usize,
    source_mismatches: usize,
}

struct XliffResult {
    vi: BTreeMap<String, String>,
    stats: XliffStats,
}

#[derive(Debug, Default)]
struct TextMap {
    by_text: BTreeMap<String, String>,
    ambiguous: usize,
}

struct Computed {
    zh_raw_keys: usize,
    zh_unique_trimmed_keys: usize,
    zh_whitespace_keys: usize,
    xliff: XliffStats,
    vi_source_counts: BTreeMap<String, usize>,
    vi_map_len: usize,
    secondary_text_keys: usize,
    secondary_ambiguous_texts: usize,
    reuse_crowdin_texts: usize,
    reuse_crowdin_ambiguous_texts: usize,
    en_map_len: usize,
    en_source_counts: BTreeMap<String, usize>,
    direct_item_translations: usize,
    corrections_total: usize,
    corrections_by_pair: BTreeMap<String, usize>,
    story_records: Option<usize>,
    story_records_without_vietnamese: Option<usize>,
    oracle_available: bool,
    oracle_mismatches: Vec<Value>,
}

/// Audits the localization source layers using the same precedence as the
/// TypeScript pipeline: Crowdin, secondary text, exact Crowdin reuse, legacy,
/// exact legacy reuse. It is read-only and never invents translations.
pub fn audit(root: &Path) -> LocalizationOutcome {
    let mut inputs = Vec::new();
    let outputs = Vec::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    if !root.is_dir() {
        errors.push(
            Issue::error(
                "LOCALIZATION_ROOT_NOT_FOUND",
                format!(
                    "The repository root does not exist or is not a directory: {}",
                    root.display()
                ),
            )
            .with_path(root.display().to_string()),
        );
        return finish(
            inputs,
            outputs,
            empty_summary(errors.len(), warnings.len()),
            errors,
            warnings,
        );
    }

    let mut summary = match compute(root, &mut inputs, &mut errors, &mut warnings) {
        Some(computed) => summary(&computed),
        None => empty_summary(errors.len(), warnings.len()),
    };
    if let Some(object) = summary.as_object_mut() {
        object.insert("errors".to_string(), json!(errors.len()));
        object.insert("warnings".to_string(), json!(warnings.len()));
    }

    finish(inputs, outputs, summary, errors, warnings)
}

fn compute(
    root: &Path,
    inputs: &mut Vec<InputRecord>,
    errors: &mut Vec<Issue>,
    warnings: &mut Vec<Issue>,
) -> Option<Computed> {
    let zh_bytes = read_input(
        root,
        &format!("{SOURCE_DIR}/{ZH_FILE}"),
        "localization-source",
        inputs,
        errors,
    )?;
    let zh_value = parse_json(&zh_bytes, &format!("{SOURCE_DIR}/{ZH_FILE}"), errors)?;
    let Value::Object(zh_object) = zh_value else {
        errors.push(Issue::error(
            "LOCALIZATION_ZH_NOT_OBJECT",
            "The Chinese TextMap must be a JSON object.",
        ));
        return None;
    };
    let zh_map: BTreeMap<String, Value> = zh_object.into_iter().collect();

    let xliff_bytes = read_input(
        root,
        &format!("{SOURCE_DIR}/{XLIFF_FILE}"),
        "localization-source",
        inputs,
        errors,
    )?;
    let xliff_text = match std::str::from_utf8(&xliff_bytes) {
        Ok(text) => text,
        Err(error) => {
            errors.push(Issue::error(
                "LOCALIZATION_XLIFF_NOT_UTF8",
                format!("The XLIFF file is not valid UTF-8: {error}"),
            ));
            return None;
        }
    };

    let secondary_vi_bytes = read_input(
        root,
        &format!("{SECONDARY_DIR}/{SECONDARY_VI_FILE}"),
        "localization-source",
        inputs,
        errors,
    )?;
    let secondary_en_bytes = read_input(
        root,
        &format!("{SECONDARY_DIR}/{SECONDARY_EN_FILE}"),
        "localization-source",
        inputs,
        errors,
    )?;
    let legacy_bytes = read_input(
        root,
        &format!("{SECONDARY_DIR}/{LEGACY_VI_FILE}"),
        "localization-source",
        inputs,
        errors,
    )?;
    let secondary_vi = parse_json(
        &secondary_vi_bytes,
        &format!("{SECONDARY_DIR}/{SECONDARY_VI_FILE}"),
        errors,
    )?;
    let secondary_en = parse_json(
        &secondary_en_bytes,
        &format!("{SECONDARY_DIR}/{SECONDARY_EN_FILE}"),
        errors,
    )?;
    let legacy = parse_json(
        &legacy_bytes,
        &format!("{SECONDARY_DIR}/{LEGACY_VI_FILE}"),
        errors,
    )?;
    let Some(secondary_vi_rows) = secondary_vi.as_array() else {
        errors.push(Issue::error(
            "LOCALIZATION_SECONDARY_NOT_ARRAY",
            "data/secondary/game_items_vi.json must contain an array.",
        ));
        return None;
    };
    let Some(secondary_en_rows) = secondary_en.as_array() else {
        errors.push(Issue::error(
            "LOCALIZATION_SECONDARY_NOT_ARRAY",
            "data/secondary/game_items.json must contain an array.",
        ));
        return None;
    };
    let Value::Object(legacy_object) = legacy else {
        errors.push(Issue::error(
            "LOCALIZATION_LEGACY_NOT_OBJECT",
            "The legacy Vietnamese master file must be a JSON object.",
        ));
        return None;
    };
    let legacy_map: BTreeMap<String, Value> = legacy_object.into_iter().collect();

    let xliff = load_xliff(xliff_text, &zh_map);
    let crowdin_vi = &xliff.vi;

    let secondary_vi_text = collect_text_translations(
        secondary_vi_rows,
        &[("name", "name_vi"), ("description", "description_vi")],
    );
    let secondary_en_text = collect_text_translations(
        secondary_en_rows,
        &[("name", "name_en"), ("description", "description_en")],
    );
    let crowdin_vi_text = collect_crowdin_by_text(crowdin_vi, &zh_map);
    let legacy_strings: BTreeMap<String, String> = legacy_map
        .iter()
        .map(|(key, value)| (key.clone(), js_text(Some(value))))
        .collect();
    let mut legacy_text = collect_crowdin_by_text(&legacy_strings, &zh_map);
    let legacy_sources: Vec<String> = legacy_text
        .by_text
        .iter()
        .filter(|(source, target)| source.as_str() == collapse(target))
        .map(|(source, _)| source.clone())
        .collect();
    for source in legacy_sources {
        legacy_text.by_text.remove(&source);
    }

    let mut vi_map = BTreeMap::new();
    let mut vi_source_by_key = BTreeMap::new();
    for (key, zh) in &zh_map {
        if let Some(target) = crowdin_vi.get(key) {
            vi_map.insert(key.clone(), target.clone());
            vi_source_by_key.insert(key.clone(), "crowdin");
            continue;
        }
        if let Some(target) =
            pick_text_translation(&collapse_js(Some(zh)), &[&secondary_vi_text.by_text])
        {
            vi_map.insert(key.clone(), target);
            vi_source_by_key.insert(key.clone(), "secondary");
            continue;
        }
        if let Some(target) =
            pick_text_translation(&collapse_js(Some(zh)), &[&crowdin_vi_text.by_text])
        {
            vi_map.insert(key.clone(), target);
            vi_source_by_key.insert(key.clone(), "reuse-crowdin");
            continue;
        }
        if let Some(legacy_value) = legacy_map.get(key) {
            let legacy_text_value = js_text(Some(legacy_value));
            if !legacy_text_value.trim().is_empty()
                && collapse(&legacy_text_value) != collapse_js(Some(zh))
            {
                vi_map.insert(key.clone(), legacy_text_value);
                vi_source_by_key.insert(key.clone(), "legacy-dist-v30");
                continue;
            }
        }
        if let Some(target) = pick_text_translation(&collapse_js(Some(zh)), &[&legacy_text.by_text])
        {
            vi_map.insert(key.clone(), target);
            vi_source_by_key.insert(key.clone(), "reuse-legacy");
        }
    }

    let mut corrections_by_pair = BTreeMap::new();
    for value in vi_map.values_mut() {
        *value = apply_corrections(value, &mut corrections_by_pair);
    }

    let mut vi_source_counts: BTreeMap<String, usize> = BTreeMap::new();
    for source in vi_source_by_key.values() {
        *vi_source_counts.entry((*source).to_string()).or_insert(0) += 1;
    }

    let hero_bytes = read_input(root, HERO_FILE, "game-table", inputs, errors)?;
    let hero_value = parse_json(&hero_bytes, HERO_FILE, errors)?;
    let Some(hero_rows) = hero_value.as_array() else {
        errors.push(Issue::error(
            "LOCALIZATION_HERO_NOT_ARRAY",
            "Hero.json must contain a top-level array.",
        ));
        return None;
    };
    let mut en_map: BTreeMap<String, String> = BTreeMap::new();
    let mut en_source_by_key: BTreeMap<String, &'static str> = BTreeMap::new();
    for hero in hero_rows {
        let Some(object) = hero.as_object() else {
            continue;
        };
        let name = js_text(object.get("Name"));
        let name_eng = js_text(object.get("NameEng"));
        if !name.is_empty() && !name_eng.is_empty() {
            en_map.insert(name.clone(), name_eng);
            en_source_by_key.insert(name, "hero-name");
        }
    }
    for (key, zh) in &zh_map {
        if en_map.contains_key(key) {
            continue;
        }
        if let Some(target) =
            pick_text_translation(&collapse_js(Some(zh)), &[&secondary_en_text.by_text])
        {
            en_map.insert(key.clone(), target);
            en_source_by_key.insert(key.clone(), "secondary");
        }
    }
    let mut en_source_counts: BTreeMap<String, usize> = BTreeMap::new();
    for source in en_source_by_key.values() {
        *en_source_counts.entry((*source).to_string()).or_insert(0) += 1;
    }

    let mut secondary_by_item: BTreeMap<String, &Value> = BTreeMap::new();
    for row in secondary_vi_rows {
        let Some(object) = row.as_object() else {
            continue;
        };
        let Some(id) = object.get("id") else {
            continue;
        };
        if id.is_null() {
            continue;
        }
        secondary_by_item.insert(
            format!("{}|{}", js_string(id), template_text(object.get("type"))),
            row,
        );
    }

    let item_bytes = read_input(
        root,
        &format!("{SOURCE_DIR}/{ITEM_FILE}"),
        "localization-source",
        inputs,
        errors,
    )?;
    let item_value = parse_json(&item_bytes, &format!("{SOURCE_DIR}/{ITEM_FILE}"), errors)?;
    let Some(item_rows) = item_value.as_array() else {
        errors.push(Issue::error(
            "LOCALIZATION_ITEMS_NOT_ARRAY",
            "ZeroERA_Items_Original_zh-Hans.json must contain an array.",
        ));
        return None;
    };
    for item in item_rows {
        let Some(object) = item.as_object() else {
            continue;
        };
        let key = format!(
            "{}|{}",
            template_text(object.get("id")),
            template_text(object.get("type"))
        );
        let Some(secondary) = secondary_by_item.get(&key) else {
            continue;
        };
        let Some(secondary) = secondary.as_object() else {
            continue;
        };
        let name = js_text(secondary.get("name_vi")).trim().to_string();
        apply_corrections(&name, &mut corrections_by_pair);
        let description = js_text(secondary.get("description_vi")).trim().to_string();
        apply_corrections(&description, &mut corrections_by_pair);
    }
    let corrections_total = corrections_by_pair.values().sum::<usize>();

    let zh_unique_trimmed_keys = zh_map
        .keys()
        .map(|key| key.trim().to_string())
        .collect::<HashSet<_>>()
        .len();
    let zh_whitespace_keys = zh_map
        .keys()
        .filter(|key| key.as_str() != key.trim())
        .count();

    let story = read_story(root, inputs, warnings);
    let (oracle_available, oracle_mismatches) = read_oracle(
        root,
        inputs,
        warnings,
        zh_map.len(),
        zh_unique_trimmed_keys,
        zh_whitespace_keys,
        &xliff.stats,
        &vi_source_counts,
        &vi_map,
        &en_map,
        &en_source_counts,
        &secondary_vi_text,
        &crowdin_vi_text,
        secondary_by_item.len(),
        corrections_total,
        &corrections_by_pair,
    );

    Some(Computed {
        zh_raw_keys: zh_map.len(),
        zh_unique_trimmed_keys,
        zh_whitespace_keys,
        xliff: xliff.stats,
        vi_source_counts,
        vi_map_len: vi_map.len(),
        secondary_text_keys: secondary_vi_text.by_text.len(),
        secondary_ambiguous_texts: secondary_vi_text.ambiguous,
        reuse_crowdin_texts: crowdin_vi_text.by_text.len(),
        reuse_crowdin_ambiguous_texts: crowdin_vi_text.ambiguous,
        en_map_len: en_map.len(),
        en_source_counts,
        direct_item_translations: secondary_by_item.len(),
        corrections_total,
        corrections_by_pair,
        story_records: story.as_ref().map(|story| story.0),
        story_records_without_vietnamese: story.map(|story| story.1),
        oracle_available,
        oracle_mismatches,
    })
}

fn summary(computed: &Computed) -> Value {
    json!({
        "sourceDirectory": SOURCE_DIR,
        "secondaryDirectory": SECONDARY_DIR,
        "zhRawKeys": computed.zh_raw_keys,
        "zhUniqueTrimmedKeys": computed.zh_unique_trimmed_keys,
        "zhWhitespaceKeys": computed.zh_whitespace_keys,
        "vi": {
            "units": computed.xliff.units,
            "rawResnames": computed.xliff.raw_resnames,
            "quotedResnames": computed.xliff.quoted_resnames,
            "normalizedKeys": computed.xliff.normalized_keys,
            "matchedKeys": computed.xliff.matched_keys,
            "contextKeys": computed.xliff.context_keys,
            "whitespaceOnlyKeys": computed.xliff.whitespace_only_keys,
            "duplicateKeys": computed.xliff.duplicate_keys,
            "duplicateExtraUnits": computed.xliff.duplicate_extra_units,
            "conflicts": computed.xliff.conflicts,
            "states": computed.xliff.states,
            "targetEqualsSource": computed.xliff.target_equals_source,
            "usableKeys": computed.vi_map_len,
            "missingKeys": computed.zh_raw_keys.saturating_sub(computed.vi_map_len),
            "sourceMismatches": computed.xliff.source_mismatches,
            "crowdinUsableKeys": computed.vi_source_counts.get("crowdin").copied().unwrap_or(0),
            "secondaryTextKeys": computed.secondary_text_keys,
            "secondaryAmbiguousTexts": computed.secondary_ambiguous_texts,
            "reuseCrowdinTexts": computed.reuse_crowdin_texts,
            "reuseCrowdinAmbiguousTexts": computed.reuse_crowdin_ambiguous_texts,
            "sourceCounts": computed.vi_source_counts,
            "translatedKeys": computed.vi_map_len,
            "unmatchedKeys": computed.zh_raw_keys.saturating_sub(computed.xliff.matched_keys),
            "corrections": {
                "total": computed.corrections_total,
                "byPair": computed.corrections_by_pair
            },
            "directItemTranslations": computed.direct_item_translations,
            "enSourceCounts": computed.en_source_counts
        },
        "enKeys": computed.en_map_len,
        "story": {
            "records": computed.story_records,
            "recordsWithoutVietnamese": computed.story_records_without_vietnamese,
            "source": if computed.story_records.is_some() { "data/normalized/story.json" } else { "unavailable" }
        },
        "oracle": {
            "available": computed.oracle_available,
            "mismatches": computed.oracle_mismatches
        },
        "errors": 0,
        "warnings": 0
    })
}

#[allow(clippy::too_many_arguments)]
fn read_oracle(
    root: &Path,
    inputs: &mut Vec<InputRecord>,
    warnings: &mut Vec<Issue>,
    zh_raw_keys: usize,
    zh_unique_trimmed_keys: usize,
    zh_whitespace_keys: usize,
    xliff: &XliffStats,
    vi_source_counts: &BTreeMap<String, usize>,
    vi_map: &BTreeMap<String, String>,
    en_map: &BTreeMap<String, String>,
    en_source_counts: &BTreeMap<String, usize>,
    secondary_vi_text: &TextMap,
    crowdin_vi_text: &TextMap,
    direct_item_translations: usize,
    corrections_total: usize,
    corrections_by_pair: &BTreeMap<String, usize>,
) -> (bool, Vec<Value>) {
    let path = root.join(LOCALIZATION_OUTPUT);
    if !path.is_file() {
        return (false, Vec::new());
    }
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            warnings.push(
                Issue::warning(
                    "LOCALIZATION_ORACLE_READ_FAILED",
                    format!("Could not read {}: {error}", path.display()),
                )
                .with_path(LOCALIZATION_OUTPUT),
            );
            return (false, Vec::new());
        }
    };
    let mut input = InputRecord::new("normalized-artifact", LOCALIZATION_OUTPUT);
    input.sha256 = Some(hash_bytes(&bytes));
    input.bytes = Some(bytes.len() as u64);
    input.exists = Some(true);
    inputs.push(input);
    let Ok(value) = serde_json::from_slice::<Value>(&bytes) else {
        warnings.push(
            Issue::warning(
                "LOCALIZATION_ORACLE_INVALID_JSON",
                "data/normalized/localization.json is not valid JSON.",
            )
            .with_path(LOCALIZATION_OUTPUT),
        );
        return (false, Vec::new());
    };
    let stats = &value["stats"];

    let mut mismatches = Vec::new();
    let mut check = |path: &str, actual: Value, expected: Value| {
        if actual != expected {
            mismatches.push(json!({"path": path, "rust": actual, "typescript": expected}));
        }
    };

    check("zhRawKeys", json!(zh_raw_keys), stats["zhRawKeys"].clone());
    check(
        "zhUniqueTrimmedKeys",
        json!(zh_unique_trimmed_keys),
        stats["zhUniqueTrimmedKeys"].clone(),
    );
    check(
        "zhWhitespaceKeys",
        json!(zh_whitespace_keys),
        stats["zhWhitespaceKeys"].clone(),
    );
    check("vi.units", json!(xliff.units), stats["vi"]["units"].clone());
    check(
        "vi.rawResnames",
        json!(xliff.raw_resnames),
        stats["vi"]["rawResnames"].clone(),
    );
    check(
        "vi.quotedResnames",
        json!(xliff.quoted_resnames),
        stats["vi"]["quotedResnames"].clone(),
    );
    check(
        "vi.normalizedKeys",
        json!(xliff.normalized_keys),
        stats["vi"]["normalizedKeys"].clone(),
    );
    check(
        "vi.matchedKeys",
        json!(xliff.matched_keys),
        stats["vi"]["matchedKeys"].clone(),
    );
    check(
        "vi.contextKeys",
        json!(xliff.context_keys),
        stats["vi"]["contextKeys"].clone(),
    );
    check(
        "vi.whitespaceOnlyKeys",
        json!(xliff.whitespace_only_keys),
        stats["vi"]["whitespaceOnlyKeys"].clone(),
    );
    check(
        "vi.duplicateKeys",
        json!(xliff.duplicate_keys),
        stats["vi"]["duplicateKeys"].clone(),
    );
    check(
        "vi.duplicateExtraUnits",
        json!(xliff.duplicate_extra_units),
        stats["vi"]["duplicateExtraUnits"].clone(),
    );
    check(
        "vi.conflicts",
        json!(xliff.conflicts),
        stats["vi"]["conflicts"].clone(),
    );
    check(
        "vi.targetEqualsSource",
        json!(xliff.target_equals_source),
        stats["vi"]["targetEqualsSource"].clone(),
    );
    check(
        "vi.usableKeys",
        json!(vi_map.len()),
        stats["vi"]["usableKeys"].clone(),
    );
    check(
        "vi.missingKeys",
        json!(zh_raw_keys.saturating_sub(vi_map.len())),
        stats["vi"]["missingKeys"].clone(),
    );
    check(
        "vi.sourceMismatches",
        json!(xliff.source_mismatches),
        stats["vi"]["sourceMismatches"].clone(),
    );
    check(
        "vi.translatedKeys",
        json!(vi_map.len()),
        stats["vi"]["translatedKeys"].clone(),
    );
    check(
        "vi.unmatchedKeys",
        json!(zh_raw_keys.saturating_sub(xliff.matched_keys)),
        stats["vi"]["unmatchedKeys"].clone(),
    );
    check(
        "vi.crowdinUsableKeys",
        json!(vi_source_counts.get("crowdin").copied().unwrap_or(0)),
        stats["vi"]["crowdinUsableKeys"].clone(),
    );
    check(
        "vi.secondaryTextKeys",
        json!(secondary_vi_text.by_text.len()),
        stats["vi"]["secondaryTextKeys"].clone(),
    );
    check(
        "vi.secondaryAmbiguousTexts",
        json!(secondary_vi_text.ambiguous),
        stats["vi"]["secondaryAmbiguousTexts"].clone(),
    );
    check(
        "vi.reuseCrowdinTexts",
        json!(crowdin_vi_text.by_text.len()),
        stats["vi"]["reuseCrowdinTexts"].clone(),
    );
    check(
        "vi.reuseCrowdinAmbiguousTexts",
        json!(crowdin_vi_text.ambiguous),
        stats["vi"]["reuseCrowdinAmbiguousTexts"].clone(),
    );
    check(
        "vi.directItemTranslations",
        json!(direct_item_translations),
        stats["vi"]["directItemTranslations"].clone(),
    );
    check(
        "vi.corrections.total",
        json!(corrections_total),
        stats["vi"]["corrections"]["total"].clone(),
    );

    let oracle_en_keys = value
        .get("en")
        .and_then(Value::as_object)
        .map(Map::len)
        .unwrap_or(0);
    check("enKeys", json!(en_map.len()), json!(oracle_en_keys));

    let mut source_keys: BTreeSet<String> = vi_source_counts.keys().cloned().collect();
    if let Some(object) = stats["vi"]["sourceCounts"].as_object() {
        source_keys.extend(object.keys().cloned());
    }
    for key in source_keys {
        check(
            &format!("vi.sourceCounts.{key}"),
            json!(vi_source_counts.get(&key).copied().unwrap_or(0)),
            stats["vi"]["sourceCounts"]
                .get(&key)
                .cloned()
                .unwrap_or(Value::Null),
        );
    }

    let mut en_source_keys: BTreeSet<String> = en_source_counts.keys().cloned().collect();
    if let Some(object) = stats["vi"]["enSourceCounts"].as_object() {
        en_source_keys.extend(object.keys().cloned());
    }
    for key in en_source_keys {
        check(
            &format!("vi.enSourceCounts.{key}"),
            json!(en_source_counts.get(&key).copied().unwrap_or(0)),
            stats["vi"]["enSourceCounts"]
                .get(&key)
                .cloned()
                .unwrap_or(Value::Null),
        );
    }

    let mut correction_keys: BTreeSet<String> = corrections_by_pair.keys().cloned().collect();
    if let Some(object) = stats["vi"]["corrections"]["byPair"].as_object() {
        correction_keys.extend(object.keys().cloned());
    }
    for key in correction_keys {
        check(
            &format!("vi.corrections.byPair.{key}"),
            json!(corrections_by_pair.get(&key).copied().unwrap_or(0)),
            stats["vi"]["corrections"]["byPair"]
                .get(&key)
                .cloned()
                .unwrap_or(Value::Null),
        );
    }

    let mut state_keys: BTreeSet<String> = xliff.states.keys().cloned().collect();
    if let Some(object) = stats["vi"]["states"].as_object() {
        state_keys.extend(object.keys().cloned());
    }
    for key in state_keys {
        check(
            &format!("vi.states.{key}"),
            json!(xliff.states.get(&key).copied().unwrap_or(0)),
            stats["vi"]["states"]
                .get(&key)
                .cloned()
                .unwrap_or(Value::Null),
        );
    }

    if !mismatches.is_empty() {
        warnings.push(
            Issue::warning(
                "LOCALIZATION_ORACLE_MISMATCH",
                format!(
                    "{} localization count(s) differ from data/normalized/localization.json.",
                    mismatches.len()
                ),
            )
            .with_path(LOCALIZATION_OUTPUT)
            .with_details(json!({ "mismatches": mismatches })),
        );
    }
    (true, mismatches)
}

fn read_story(
    root: &Path,
    inputs: &mut Vec<InputRecord>,
    warnings: &mut Vec<Issue>,
) -> Option<(usize, usize)> {
    let path = root.join(STORY_OUTPUT);
    if !path.is_file() {
        return None;
    }
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            warnings.push(
                Issue::warning(
                    "LOCALIZATION_STORY_READ_FAILED",
                    format!("Could not read {}: {error}", path.display()),
                )
                .with_path(STORY_OUTPUT),
            );
            return None;
        }
    };
    let mut input = InputRecord::new("normalized-artifact", STORY_OUTPUT);
    input.sha256 = Some(hash_bytes(&bytes));
    input.bytes = Some(bytes.len() as u64);
    input.exists = Some(true);
    inputs.push(input);
    let Ok(value) = serde_json::from_slice::<Value>(&bytes) else {
        warnings.push(
            Issue::warning(
                "LOCALIZATION_STORY_INVALID_JSON",
                "data/normalized/story.json is not valid JSON.",
            )
            .with_path(STORY_OUTPUT),
        );
        return None;
    };
    let rows = value.as_array()?;
    let without = rows
        .iter()
        .filter(|row| {
            !nested_vi_truthy(row.get("titleValue"))
                && !nested_vi_truthy(row.get("textValue"))
                && !row
                    .get("lines")
                    .and_then(Value::as_array)
                    .is_some_and(|lines| {
                        lines
                            .iter()
                            .any(|line| nested_vi_truthy(line.get("textValue")))
                    })
        })
        .count();
    Some((rows.len(), without))
}

fn nested_vi_truthy(value: Option<&Value>) -> bool {
    value.and_then(|value| value.get("vi")).is_some_and(truthy)
}

fn truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(value) => *value,
        Value::Number(value) => value.as_f64() != Some(0.0),
        Value::String(value) => !value.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

fn load_xliff(xml: &str, zh_map: &BTreeMap<String, Value>) -> XliffResult {
    let units = trans_units(xml);
    let unit_count = units.len();
    let trimmed_zh_keys: HashSet<String> = zh_map
        .keys()
        .filter(|key| key.as_str() != key.trim())
        .map(|key| key.trim().to_string())
        .collect();
    let mut states: BTreeMap<String, usize> = BTreeMap::new();
    let mut context_keys = BTreeSet::new();
    let mut whitespace_only_keys = BTreeSet::new();
    let mut raw_resnames = HashSet::new();
    let mut normalized_keys = HashSet::new();
    let mut quoted_resnames = 0usize;
    let mut target_equals_source = 0usize;
    let mut source_mismatches = 0usize;
    let mut by_key: BTreeMap<String, Vec<XliffUnit>> = BTreeMap::new();

    for unit in units {
        raw_resnames.insert(unit.raw_resname.clone());
        normalized_keys.insert(unit.key.clone());
        if unit.raw_resname.trim().starts_with('"') && unit.raw_resname.trim().ends_with('"') {
            quoted_resnames += 1;
        }
        let state = unit.state.clone().unwrap_or_else(|| "none".to_string());
        *states.entry(state).or_insert(0) += 1;
        if !unit.target.is_empty() && unit.target == unit.source {
            target_equals_source += 1;
        }

        if unit.key.is_empty() {
            continue;
        }
        let Some(zh) = zh_map.get(&unit.key) else {
            if trimmed_zh_keys.contains(&unit.key) {
                whitespace_only_keys.insert(unit.key.clone());
            } else {
                context_keys.insert(unit.key.clone());
            }
            continue;
        };
        if !unit.source.is_empty() && collapse(&js_text(Some(zh))) != collapse(&unit.source) {
            source_mismatches += 1;
        }
        by_key.entry(unit.key.clone()).or_default().push(unit);
    }

    let mut vi = BTreeMap::new();
    let mut duplicate_keys = 0usize;
    let mut duplicate_extra_units = 0usize;
    let mut conflicts = 0usize;
    for (key, list) in &by_key {
        let targets: BTreeSet<&str> = list
            .iter()
            .map(|unit| unit.target.as_str())
            .filter(|target| !target.is_empty())
            .collect();
        if list.len() > 1 {
            duplicate_keys += 1;
            duplicate_extra_units += list.len() - 1;
        }
        if targets.len() > 1 {
            conflicts += 1;
            continue;
        }
        let chosen = list.iter().find(|unit| {
            !unit.target.is_empty()
                && unit.target != unit.source
                && matches!(unit.state.as_deref(), Some("translated" | "final"))
        });
        if let Some(chosen) = chosen
            && targets.len() == 1
        {
            let all_match = list.iter().all(|unit| {
                unit.source.is_empty()
                    || collapse(&unit.source) == collapse(&js_text(zh_map.get(key)))
            });
            if all_match {
                vi.insert(key.clone(), chosen.target.clone());
            }
        }
    }

    let stats = XliffStats {
        units: unit_count,
        raw_resnames: raw_resnames.len(),
        quoted_resnames,
        normalized_keys: normalized_keys.len(),
        matched_keys: by_key.len(),
        context_keys: context_keys.len(),
        whitespace_only_keys: whitespace_only_keys.len(),
        duplicate_keys,
        duplicate_extra_units,
        conflicts,
        states,
        target_equals_source,
        source_mismatches,
    };
    XliffResult { vi, stats }
}

struct XliffUnit {
    raw_resname: String,
    key: String,
    source: String,
    target: String,
    state: Option<String>,
}

fn trans_units(xml: &str) -> Vec<XliffUnit> {
    let mut units = Vec::new();
    let mut search = 0usize;
    while let Some(start) = find_tag_open(xml, "trans-unit", search) {
        let Some(attrs_end) = xml[start..].find('>') else {
            break;
        };
        let attrs = &xml[start + "<trans-unit".len()..start + attrs_end];
        let body_start = start + attrs_end + 1;
        let Some(body_end) = xml[body_start..].find("</trans-unit>") else {
            break;
        };
        let body = &xml[body_start..body_start + body_end];
        let raw_resname = xml_attr(attrs, "resname").unwrap_or_default();
        let (source, target, state) = if let Some(target_start) = find_tag_open(body, "target", 0) {
            let target_attrs_end = body[target_start..].find('>').unwrap_or(body.len());
            let target_attrs =
                &body[target_start + "<target".len()..target_start + target_attrs_end];
            let target_body_start = target_start + target_attrs_end + 1;
            let target_body_end = body[target_body_start..]
                .find("</target>")
                .map(|offset| target_body_start + offset)
                .unwrap_or(body.len());
            let target = decode_xml(&body[target_body_start..target_body_end])
                .trim()
                .to_string();
            (
                tag_content(body, "source"),
                target,
                xml_attr(target_attrs, "state"),
            )
        } else {
            (tag_content(body, "source"), String::new(), None)
        };
        units.push(XliffUnit {
            key: normalize_resname(&raw_resname),
            raw_resname,
            source,
            target,
            state,
        });
        search = body_start + body_end + "</trans-unit>".len();
    }
    units
}

fn find_tag_open(text: &str, tag: &str, from: usize) -> Option<usize> {
    let needle = format!("<{tag}");
    let mut search = from;
    while let Some(position) = text[search..].find(&needle) {
        let start = search + position;
        let after = start + needle.len();
        let boundary = text[after..]
            .chars()
            .next()
            .is_none_or(|character| !(character.is_ascii_alphanumeric() || character == '_'));
        if boundary {
            return Some(start);
        }
        search = after;
    }
    None
}

fn tag_content(body: &str, tag: &str) -> String {
    let Some(start) = find_tag_open(body, tag, 0) else {
        return String::new();
    };
    let Some(attrs_end) = body[start..].find('>') else {
        return String::new();
    };
    let content_start = start + attrs_end + 1;
    let closing = format!("</{tag}>");
    let Some(content_end) = body[content_start..].find(&closing) else {
        return String::new();
    };
    decode_xml(&body[content_start..content_start + content_end])
        .trim()
        .to_string()
}

fn xml_attr(attrs: &str, name: &str) -> Option<String> {
    let mut search = 0usize;
    while let Some(position) = attrs[search..].find(name) {
        let mut index = search + position + name.len();
        let rest = &attrs[index..];
        index += rest.len() - rest.trim_start().len();
        if !attrs[index..].starts_with('=') {
            search = search + position + name.len();
            continue;
        }
        index += 1;
        let rest = &attrs[index..];
        index += rest.len() - rest.trim_start().len();
        if !attrs[index..].starts_with('"') {
            search = search + position + name.len();
            continue;
        }
        let value_start = index + 1;
        if let Some(value_end) = attrs[value_start..].find('"') {
            return Some(decode_xml(&attrs[value_start..value_start + value_end]));
        }
        return None;
    }
    None
}

fn normalize_resname(value: &str) -> String {
    let mut key = decode_xml(value).trim().to_string();
    for _ in 0..3 {
        if key.len() >= 2 && key.starts_with('"') && key.ends_with('"') {
            key = key[1..key.len() - 1].trim().to_string();
        } else {
            break;
        }
    }
    key
}

fn decode_xml(value: &str) -> String {
    let mut text = decode_numeric_entities(value);
    for (from, to) in [
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&quot;", "\""),
        ("&apos;", "'"),
        ("&amp;", "&"),
    ] {
        text = text.replace(from, to);
    }
    text
}

fn decode_numeric_entities(value: &str) -> String {
    let mut output = String::new();
    let mut rest = value;
    while let Some(position) = rest.find("&#") {
        output.push_str(&rest[..position]);
        let after = &rest[position + 2..];
        let (radix, digits_start) = if after.starts_with('x') || after.starts_with('X') {
            (16, 1)
        } else {
            (10, 0)
        };
        let digits = &after[digits_start..];
        let end = digits
            .find(|character: char| !character.is_digit(radix))
            .unwrap_or(digits.len());
        if end == 0 || !digits[end..].starts_with(';') {
            output.push_str("&#");
            rest = after;
            continue;
        }
        let code = u32::from_str_radix(&digits[..end], radix).ok();
        match code.and_then(char::from_u32) {
            Some(character) => {
                output.push(character);
                rest = &digits[end + 1..];
            }
            None => {
                output.push_str("&#");
                rest = after;
            }
        }
    }
    output.push_str(rest);
    output
}

fn collapse(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn collapse_js(value: Option<&Value>) -> String {
    collapse(&js_text(value))
}

fn js_text(value: Option<&Value>) -> String {
    match value {
        None | Some(Value::Null) => String::new(),
        Some(value) => js_string(value),
    }
}

fn template_text(value: Option<&Value>) -> String {
    match value {
        None => "undefined".to_string(),
        Some(Value::Null) => "null".to_string(),
        Some(value) => js_string(value),
    }
}

fn apply_corrections(text: &str, counts: &mut BTreeMap<String, usize>) -> String {
    let mut corrected = text.to_string();
    for (from, to) in VI_CORRECTIONS {
        let count = corrected.matches(from).count();
        if count > 0 {
            *counts.entry(format!("{from} → {to}")).or_insert(0) += count;
            corrected = corrected.replace(from, to);
        }
    }
    corrected
}

fn collect_text_translations(rows: &[Value], pairs: &[(&str, &str)]) -> TextMap {
    let mut values: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for row in rows {
        let Some(object) = row.as_object() else {
            continue;
        };
        for (source_field, target_field) in pairs {
            let source = collapse_js(object.get(*source_field));
            let target = js_text(object.get(*target_field)).trim().to_string();
            if source.is_empty() || target.is_empty() || target == source {
                continue;
            }
            values.entry(source).or_default().insert(target);
        }
    }
    let mut by_text = BTreeMap::new();
    let mut ambiguous = 0usize;
    for (source, targets) in values {
        if targets.len() == 1 {
            if let Some(target) = targets.into_iter().next() {
                by_text.insert(source, target);
            }
        } else {
            ambiguous += 1;
        }
    }
    TextMap { by_text, ambiguous }
}

fn collect_crowdin_by_text(
    vi: &BTreeMap<String, String>,
    zh_map: &BTreeMap<String, Value>,
) -> TextMap {
    let mut values: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for (key, target) in vi {
        let source = collapse_js(zh_map.get(key));
        if source.is_empty() || target.is_empty() {
            continue;
        }
        values.entry(source).or_default().insert(target.clone());
    }
    let mut by_text = BTreeMap::new();
    let mut ambiguous = 0usize;
    for (source, targets) in values {
        if targets.len() == 1 {
            if let Some(target) = targets.into_iter().next() {
                by_text.insert(source, target);
            }
        } else {
            ambiguous += 1;
        }
    }
    TextMap { by_text, ambiguous }
}

fn pick_text_translation(text: &str, maps: &[&BTreeMap<String, String>]) -> Option<String> {
    let key = collapse(text);
    if key.is_empty() {
        return None;
    }
    for map in maps {
        if let Some(value) = map.get(&key)
            && !value.is_empty()
        {
            return Some(value.clone());
        }
    }
    None
}

fn read_input(
    root: &Path,
    relative: &str,
    role: &str,
    inputs: &mut Vec<InputRecord>,
    errors: &mut Vec<Issue>,
) -> Option<Vec<u8>> {
    let path = root.join(relative);
    let display = relative.to_string();
    match fs::read(&path) {
        Ok(bytes) => {
            let mut record = InputRecord::new(role, display);
            record.sha256 = Some(hash_bytes(&bytes));
            record.bytes = Some(bytes.len() as u64);
            record.exists = Some(true);
            inputs.push(record);
            Some(bytes)
        }
        Err(error) => {
            let mut record = InputRecord::new(role, display.clone());
            record.exists = Some(false);
            inputs.push(record);
            errors.push(
                Issue::error(
                    "LOCALIZATION_INPUT_READ_FAILED",
                    format!("Could not read {display}: {error}"),
                )
                .with_path(display),
            );
            None
        }
    }
}

fn parse_json(bytes: &[u8], display: &str, errors: &mut Vec<Issue>) -> Option<Value> {
    let bytes = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes);
    match serde_json::from_slice(bytes) {
        Ok(value) => Some(value),
        Err(error) => {
            errors.push(
                Issue::error(
                    "LOCALIZATION_INVALID_JSON",
                    format!("Invalid JSON in {display}: {error}"),
                )
                .with_path(display),
            );
            None
        }
    }
}

fn empty_summary(errors: usize, warnings: usize) -> Value {
    json!({
        "sourceDirectory": SOURCE_DIR,
        "secondaryDirectory": SECONDARY_DIR,
        "zhRawKeys": 0,
        "zhUniqueTrimmedKeys": 0,
        "zhWhitespaceKeys": 0,
        "vi": {
            "units": 0,
            "rawResnames": 0,
            "quotedResnames": 0,
            "normalizedKeys": 0,
            "matchedKeys": 0,
            "contextKeys": 0,
            "whitespaceOnlyKeys": 0,
            "duplicateKeys": 0,
            "duplicateExtraUnits": 0,
            "conflicts": 0,
            "states": {},
            "targetEqualsSource": 0,
            "usableKeys": 0,
            "missingKeys": 0,
            "sourceMismatches": 0,
            "crowdinUsableKeys": 0,
            "secondaryTextKeys": 0,
            "secondaryAmbiguousTexts": 0,
            "reuseCrowdinTexts": 0,
            "reuseCrowdinAmbiguousTexts": 0,
            "sourceCounts": {},
            "translatedKeys": 0,
            "unmatchedKeys": 0,
            "corrections": { "total": 0, "byPair": {} },
            "directItemTranslations": 0,
            "enSourceCounts": {}
        },
        "enKeys": 0,
        "story": {
            "records": Value::Null,
            "recordsWithoutVietnamese": Value::Null,
            "source": "unavailable"
        },
        "oracle": {
            "available": false,
            "mismatches": []
        },
        "errors": errors,
        "warnings": warnings
    })
}

fn finish(
    inputs: Vec<InputRecord>,
    outputs: Vec<ArtifactRecord>,
    summary: Value,
    errors: Vec<Issue>,
    warnings: Vec<Issue>,
) -> LocalizationOutcome {
    LocalizationOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::audit;
    use std::path::Path;

    #[test]
    fn reproduces_the_typescript_localization_counts() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let outcome = audit(&root);

        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        let summary = &outcome.summary;
        assert_eq!(summary["zhRawKeys"], 10_396);
        assert_eq!(summary["zhUniqueTrimmedKeys"], 10_392);
        assert_eq!(summary["zhWhitespaceKeys"], 5);
        assert_eq!(summary["vi"]["units"], 13_229);
        assert_eq!(summary["vi"]["rawResnames"], 12_986);
        assert_eq!(summary["vi"]["quotedResnames"], 8_904);
        assert_eq!(summary["vi"]["normalizedKeys"], 12_982);
        assert_eq!(summary["vi"]["matchedKeys"], 10_391);
        assert_eq!(summary["vi"]["contextKeys"], 2_590);
        assert_eq!(summary["vi"]["whitespaceOnlyKeys"], 1);
        assert_eq!(summary["vi"]["duplicateKeys"], 4);
        assert_eq!(summary["vi"]["duplicateExtraUnits"], 4);
        assert_eq!(summary["vi"]["conflicts"], 4);
        assert_eq!(summary["vi"]["targetEqualsSource"], 12_042);
        assert_eq!(summary["vi"]["usableKeys"], 10_237);
        assert_eq!(summary["vi"]["missingKeys"], 159);
        assert_eq!(summary["vi"]["sourceMismatches"], 4);
        assert_eq!(summary["vi"]["translatedKeys"], 10_237);
        assert_eq!(summary["vi"]["crowdinUsableKeys"], 1_164);
        assert_eq!(summary["vi"]["secondaryTextKeys"], 688);
        assert_eq!(summary["vi"]["secondaryAmbiguousTexts"], 1);
        assert_eq!(summary["vi"]["reuseCrowdinTexts"], 1_071);
        assert_eq!(summary["vi"]["reuseCrowdinAmbiguousTexts"], 7);
        assert_eq!(summary["vi"]["sourceCounts"]["crowdin"], 1_164);
        assert_eq!(summary["vi"]["sourceCounts"]["secondary"], 669);
        assert_eq!(summary["vi"]["sourceCounts"]["reuse-crowdin"], 203);
        assert_eq!(summary["vi"]["sourceCounts"]["legacy-dist-v30"], 8_201);
        assert_eq!(summary["vi"]["corrections"]["total"], 60);
        assert_eq!(
            summary["vi"]["corrections"]["byPair"]["Lưu Phong → Liufeng"],
            52
        );
        assert_eq!(summary["vi"]["corrections"]["byPair"]["Yongzhou → Oday"], 8);
        assert_eq!(summary["vi"]["directItemTranslations"], 382);
        assert_eq!(summary["vi"]["enSourceCounts"]["hero-name"], 22);
        assert_eq!(summary["vi"]["enSourceCounts"]["secondary"], 836);
        assert_eq!(summary["enKeys"], 858);
        assert_eq!(summary["story"]["records"], 1_214);
        assert_eq!(summary["story"]["recordsWithoutVietnamese"], 528);
        assert!(
            outcome.summary["oracle"]["mismatches"]
                .as_array()
                .is_some_and(|mismatches| mismatches.is_empty()),
            "Rust localization counts must match the TypeScript oracle: {}",
            outcome.summary["oracle"]
        );
    }
}
