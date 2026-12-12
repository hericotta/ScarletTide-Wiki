#!/usr/bin/env node
/**
 * Build the evidence-based Vietnamese localization intelligence layer.
 *
 * Inputs (all repository-tracked, no network):
 *   data/source/Thủy Triều Đỏ_ ZeroERA_vi.xliff
 *   data/source/StringCn_zh-Hans.textmap.json
 *   data/localization/languages.json
 *
 * Outputs:
 *   data/localization/intelligence/vi-corpus.json
 *   data/localization/intelligence/vi-style-metrics.json
 *   data/localization/intelligence/vi-terminology-observations.json
 *   data/localization/intelligence/coverage.json
 *   data/localization/candidates/vi-untranslated-candidates.json
 *
 * The corpus is an observation layer, not an approval layer. Translated and
 * final segments are recorded with their XLIFF state; no segment is promoted.
 *
 * Usage:
 *   node scripts/localization/build-intelligence.mjs
 *   node scripts/localization/build-intelligence.mjs --check
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const XLIFF_REL = 'data/source/Thủy Triều Đỏ_ ZeroERA_vi.xliff';
const TEXTMAP_REL = 'data/source/StringCn_zh-Hans.textmap.json';
const LANGUAGES_REL = 'data/localization/languages.json';
const INTELLIGENCE_REL = 'data/localization/intelligence';
const CANDIDATES_REL = 'data/localization/candidates';
const CANDIDATE_FILE = 'vi-untranslated-candidates.json';
const CANDIDATE_LIMIT = 200;

const ADDRESS_TERMS = [
  'bạn',
  'ngươi',
  'hắn',
  'nàng',
  'cô',
  'cậu',
  'anh',
  'chị',
  'em',
  'ông',
  'bà',
  'họ',
  'mình',
  'chúng ta',
  'chúng tôi',
  'đại nhân',
  'tiền bối',
  'thủ lĩnh',
  'thuyền trưởng',
  'chỉ huy',
  'quản lý',
  'xưởng trưởng',
  'chủ tịch',
  'phó chủ tịch'
];

const SENTENCE_STARTERS = new Set(
  [
    'trước',
    'sau',
    'khi',
    'nếu',
    'bạn',
    'hãy',
    'để',
    'có',
    'không',
    'mỗi',
    'tất',
    'và',
    'nhưng',
    'vì',
    'do',
    'từ',
    'trong',
    'ngoài',
    'trên',
    'dưới',
    'với',
    'cho',
    'của',
    'một',
    'các',
    'những',
    'hệ',
    'thông'
  ].map((item) => item.toLowerCase())
);

const PLACEHOLDER_PATTERNS = {
  brace: /\{[^{}\n]+\}/g,
  percent: /%(?:\d+\$)?[-+0#]*\d*(?:\.\d+)?[sdif]/g,
  html: /<\/?[A-Za-z][^<>]*>/g
};

const INTERNAL_FIELD =
  /(?:^|\.)(?:Comment|ID|Icon|DataName|Effect|Cond|RereLevel)$/i;

const HAN_CHARACTER = /\p{Script=Han}/u;

export function decodeXml(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseAttributes(raw) {
  const attrs = {};
  const pattern = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g;
  let match;
  while ((match = pattern.exec(raw))) {
    attrs[match[1]] = decodeXml(match[2]);
  }
  return attrs;
}

function extractElement(body, tag) {
  const match = body.match(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`));
  if (!match) return { attrs: {}, text: '' };
  return { attrs: parseAttributes(match[1]), text: decodeXml(match[2]) };
}

export function parseXliff(xml) {
  const files = [];
  const filePattern = /<file\b([^>]*)>([\s\S]*?)<\/file>/g;
  let fileMatch;
  while ((fileMatch = filePattern.exec(xml))) {
    const fileAttrs = parseAttributes(fileMatch[1]);
    const units = [];
    const unitPattern = /<trans-unit\b([^>]*)>([\s\S]*?)<\/trans-unit>/g;
    let unitMatch;
    while ((unitMatch = unitPattern.exec(fileMatch[2]))) {
      const attrs = parseAttributes(unitMatch[1]);
      const body = unitMatch[2];
      const source = extractElement(body, 'source');
      const target = extractElement(body, 'target');
      units.push({
        id: attrs.id ?? '',
        resname: attrs.resname ?? '',
        approved: attrs.approved ?? null,
        source: normalizeText(source.text),
        target: normalizeText(target.text),
        state: target.attrs.state ?? null
      });
    }
    files.push({
      id: fileAttrs.id ?? '',
      original: fileAttrs.original ?? '',
      sourceLanguage: fileAttrs['source-language'] ?? '',
      targetLanguage: fileAttrs['target-language'] ?? '',
      units
    });
  }
  return files;
}

function normalizeText(value) {
  return String(value).replace(/\r\n/g, '\n').trim();
}

function charLength(value) {
  return Array.from(value).length;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function summarize(values) {
  if (values.length === 0) {
    return { count: 0, total: 0, mean: 0, median: 0, p90: 0, min: 0, max: 0 };
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    count: values.length,
    total,
    mean: Number((total / values.length).toFixed(2)),
    median: Number(median(values).toFixed(2)),
    p90: percentile(values, 90),
    min: Math.min(...values),
    max: Math.max(...values)
  };
}

function matches(text, pattern) {
  return text.match(pattern) ?? [];
}

function sorted(values) {
  return [...values].sort();
}

function sameMultiset(left, right) {
  return JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));
}

function stripProtectedTokens(text) {
  return text
    .replace(PLACEHOLDER_PATTERNS.brace, ' ')
    .replace(PLACEHOLDER_PATTERNS.percent, ' ')
    .replace(PLACEHOLDER_PATTERNS.html, ' ')
    .replace(/(\d)[.,](\d{3})(?!\d)/g, '$1$2');
}

function tokenize(text) {
  return (text.toLowerCase().match(/\p{L}[\p{L}\p{M}\p{N}]*|\p{N}+/gu) ?? []).filter(Boolean);
}

function containsSequence(haystack, needle) {
  if (needle.length === 0 || haystack.length < needle.length) return false;
  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function countSequence(haystack, needle) {
  if (needle.length === 0 || haystack.length < needle.length) return 0;
  let count = 0;
  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    let matched = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) {
        matched = false;
        break;
      }
    }
    if (matched) count += 1;
  }
  return count;
}

function truncate(value, limit = 160) {
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function sha256File(relativePath) {
  return createHash('sha256').update(fs.readFileSync(path.join(ROOT, relativePath))).digest('hex');
}

function fileStats(units) {
  const stats = {
    units: units.length,
    translated: 0,
    final: 0,
    needsTranslation: 0,
    needsTranslationTargetEchoesSource: 0,
    needsTranslationOtherTargets: 0,
    approvedAttrYes: 0
  };
  for (const unit of units) {
    if (unit.state === 'translated' && unit.target) stats.translated += 1;
    if (unit.state === 'final' && unit.target) stats.final += 1;
    if (unit.state === 'needs-translation' || !unit.state) {
      stats.needsTranslation += 1;
      if (unit.source && unit.target === unit.source) {
        stats.needsTranslationTargetEchoesSource += 1;
      } else if (unit.target) {
        stats.needsTranslationOtherTargets += 1;
      }
    }
    if (unit.approved === 'yes') stats.approvedAttrYes += 1;
  }
  return stats;
}

function buildCorpus(files, generatedAt) {
  const segments = [];
  const perFile = {};
  for (const file of files) {
    const stats = fileStats(file.units);
    perFile[file.original] = stats;
    for (const unit of file.units) {
      if (!unit.target) continue;
      if (unit.state !== 'translated' && unit.state !== 'final') continue;
      segments.push({
        file: file.original,
        stringId: Number(unit.id),
        key: unit.resname,
        source: unit.source,
        target: unit.target,
        state: unit.state,
        approvedAttr: unit.approved === 'yes'
      });
    }
  }
  segments.sort((left, right) => {
    if (left.file !== right.file) return left.file.localeCompare(right.file);
    return left.stringId - right.stringId;
  });
  const totals = Object.values(perFile).reduce(
    (accumulator, stats) => ({
      units: accumulator.units + stats.units,
      needsTranslation: accumulator.needsTranslation + stats.needsTranslation,
      needsTranslationTargetEchoesSource:
        accumulator.needsTranslationTargetEchoesSource +
        stats.needsTranslationTargetEchoesSource,
      needsTranslationOtherTargets:
        accumulator.needsTranslationOtherTargets + stats.needsTranslationOtherTargets
    }),
    {
      units: 0,
      needsTranslation: 0,
      needsTranslationTargetEchoesSource: 0,
      needsTranslationOtherTargets: 0
    }
  );
  return {
    schemaVersion: 1,
    generatedAt,
    description:
      'Vietnamese parallel segments exported from Crowdin in XLIFF. Observation layer only; state is preserved and no segment is promoted.',
    sourceLanguage: 'zh-CN',
    targetLanguage: 'vi',
    inputs: {
      xliff: XLIFF_REL,
      xliffSha256: sha256File(XLIFF_REL)
    },
    stats: {
      files: files.length,
      units: totals.units,
      segments: segments.length,
      untranslated: totals.needsTranslation,
      untranslatedTargetEchoesSource: totals.needsTranslationTargetEchoesSource,
      untranslatedOtherTargets: totals.needsTranslationOtherTargets,
      notes: [
        'In this export, untranslated units carry the Chinese source text in <target>; they are excluded from segments.',
        'Only target state translated or final is included in the corpus. Approval state is not inferred from XLIFF.'
      ],
      byFile: perFile
    },
    segments
  };
}

function buildMetrics(files, corpus) {
  const segments = corpus.segments;
  const sourceLengths = segments.map((segment) => charLength(segment.source));
  const targetLengths = segments.map((segment) => charLength(segment.target));

  const placeholderMismatches = [];
  const digitMismatches = [];
  const digitOrderOnly = [];
  const punctuationOnly = [];
  const shortRatio = [];
  const hanInTarget = [];
  const targetEqualsSource = [];
  const equalSuffixes = {};
  const bracketCounts = {};
  const endingCounts = {};

  for (const segment of segments) {
    for (const [kind, pattern] of Object.entries(PLACEHOLDER_PATTERNS)) {
      if (!sameMultiset(matches(segment.source, pattern), matches(segment.target, pattern))) {
        placeholderMismatches.push({
          kind,
          key: segment.key,
          source: truncate(segment.source),
          target: truncate(segment.target)
        });
      }
    }

    const digit = analyzeDigits(segment);
    if (digit.status === 'content-mismatch') {
      digitMismatches.push({
        key: segment.key,
        source: truncate(segment.source),
        target: truncate(segment.target),
        missing: digit.missing,
        extra: digit.extra,
        explained: digit.explained,
        unexplainedMissing: digit.unexplainedMissing,
        unexplainedExtra: digit.unexplainedExtra
      });
    } else if (digit.status === 'order-only') {
      digitOrderOnly.push({ key: segment.key, sourceDigits: digit.sourceDigits });
    }

    if (isPunctuationOnly(segment.target) && charLength(segment.source) >= 5) {
      punctuationOnly.push({
        key: segment.key,
        source: truncate(segment.source),
        target: segment.target
      });
    }

    const sourceLength = charLength(segment.source);
    const targetLength = charLength(segment.target);
    if (sourceLength >= 20 && targetLength / sourceLength < 0.1) {
      shortRatio.push({
        key: segment.key,
        source: truncate(segment.source),
        target: truncate(segment.target),
        sourceLength,
        targetLength
      });
    }

    if (HAN_CHARACTER.test(segment.target)) {
      hanInTarget.push({
        key: segment.key,
        target: truncate(segment.target)
      });
    }

    if (segment.target === segment.source) {
      const suffix = lastKeySegment(segment.key);
      equalSuffixes[suffix] = (equalSuffixes[suffix] ?? 0) + 1;
      targetEqualsSource.push({
        key: segment.key,
        file: segment.file,
        source: truncate(segment.source)
      });
    }

    for (const character of ['(', ')', '（', '）', '[', ']', '【', '】', '“', '”', '"']) {
      bracketCounts[character] = (bracketCounts[character] ?? 0) + matches(segment.target, new RegExp(escapeRegExp(character), 'g')).length;
    }

    const trimmed = segment.target.trim();
    const last = trimmed ? Array.from(trimmed).at(-1) : '';
    const category = '.!?…:;)]”"'.includes(last) ? last : last ? 'none' : 'empty';
    endingCounts[category] = (endingCounts[category] ?? 0) + 1;
  }

  const unexplainedDigitMismatches = digitMismatches.filter(
    (entry) => entry.unexplainedMissing.length > 0 || entry.unexplainedExtra.length > 0
  );
  const unexplainedDigitMismatchesNonComment = unexplainedDigitMismatches.filter(
    (entry) => !/Comment$/i.test(entry.key)
  );

  const tokensBySegment = segments.map((segment) => tokenize(segment.target));
  const addressTerms = ADDRESS_TERMS.map((term) => {
    const needle = tokenize(term);
    let segmentsCount = 0;
    let occurrences = 0;
    for (const tokens of tokensBySegment) {
      if (containsSequence(tokens, needle)) {
        segmentsCount += 1;
        occurrences += countSequence(tokens, needle);
      }
    }
    return { term, segments: segmentsCount, occurrences };
  })
    .filter((item) => item.occurrences > 0)
    .sort((left, right) => right.occurrences - left.occurrences || left.term.localeCompare(right.term));

  const bigramCounts = new Map();
  const trigramCounts = new Map();
  for (const tokens of tokensBySegment) {
    for (let index = 0; index < tokens.length - 1; index += 1) {
      const bigram = `${tokens[index]} ${tokens[index + 1]}`;
      bigramCounts.set(bigram, (bigramCounts.get(bigram) ?? 0) + 1);
    }
    for (let index = 0; index < tokens.length - 2; index += 1) {
      const trigram = `${tokens[index]} ${tokens[index + 1]} ${tokens[index + 2]}`;
      trigramCounts.set(trigram, (trigramCounts.get(trigram) ?? 0) + 1);
    }
  }
  const topN = (map, limit) =>
    [...map.entries()]
      .filter(([, count]) => count >= 2)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, limit)
      .map(([phrase, count]) => ({ phrase, count }));

  const punctuation = {
    brackets: bracketCounts,
    endings: endingCounts
  };

  const proseSegments = segments.filter(
    (segment) =>
      segment.target !== segment.source &&
      !INTERNAL_FIELD.test(segment.key.replace(/^"|"$/g, ''))
  );
  const proseSourceLengths = proseSegments.map((segment) => charLength(segment.source));
  const proseTargetLengths = proseSegments.map((segment) => charLength(segment.target));
  const proseSourceTotal = proseSourceLengths.reduce((sum, value) => sum + value, 0);
  const proseTargetTotal = proseTargetLengths.reduce((sum, value) => sum + value, 0);

  return {
    schemaVersion: 1,
    generatedAt: corpus.generatedAt,
    corpusSegments: segments.length,
    corpusStates: countValues(segments.map((segment) => segment.state)),
    sourceLength: summarize(sourceLengths),
    targetLength: summarize(targetLengths),
    lengthRatio:
      sourceLengths.reduce((sum, value) => sum + value, 0) > 0
        ? Number(
            (
              targetLengths.reduce((sum, value) => sum + value, 0) /
              sourceLengths.reduce((sum, value) => sum + value, 0)
            ).toFixed(3)
          )
        : 0,
    prose: {
      segments: proseSegments.length,
      sourceLength: summarize(proseSourceLengths),
      targetLength: summarize(proseTargetLengths),
      lengthRatio:
        proseSourceTotal > 0 ? Number((proseTargetTotal / proseSourceTotal).toFixed(3)) : 0,
      note:
        'Excludes segments where target equals source and internal fields (Comment, ID, Icon, DataName, Effect, Cond, RereLevel).'
    },
    technical: {
      placeholderMismatches: placeholderMismatches.length,
      placeholderMismatchExamples: placeholderMismatches.slice(0, 10),
      digitMismatches: digitMismatches.length,
      digitMismatchExamples: digitMismatches.slice(0, 10),
      segmentsWithBracePlaceholders: segments.filter((segment) =>
        matches(segment.source, PLACEHOLDER_PATTERNS.brace).length > 0
      ).length,
      segmentsWithPercentPlaceholders: segments.filter((segment) =>
        matches(segment.source, PLACEHOLDER_PATTERNS.percent).length > 0
      ).length,
      segmentsWithHtmlTags: segments.filter((segment) =>
        matches(segment.source, PLACEHOLDER_PATTERNS.html).length > 0
      ).length
    },
    punctuation,
    qualitySignals: {
      placeholderMismatches: {
        count: placeholderMismatches.length,
        examples: placeholderMismatches.slice(0, 10)
      },
      digitMultisetMismatches: {
        count: digitMismatches.length,
        examples: digitMismatches.slice(0, 40)
      },
      unexplainedDigitMismatches: {
        count: unexplainedDigitMismatches.length,
        nonCommentCount: unexplainedDigitMismatchesNonComment.length,
        examples: unexplainedDigitMismatchesNonComment.slice(0, 30)
      },
      digitOrderOnlyReorders: {
        count: digitOrderOnly.length,
        examples: digitOrderOnly.slice(0, 5)
      },
      punctuationOnlyTargets: {
        count: punctuationOnly.length,
        examples: punctuationOnly.slice(0, 10)
      },
      suspiciousShortTargets: {
        count: shortRatio.length,
        examples: shortRatio.slice(0, 10)
      },
      hanInTarget: {
        count: hanInTarget.length,
        examples: hanInTarget.slice(0, 20)
      },
      targetEqualsSource: {
        count: targetEqualsSource.length,
        byKeySuffix: equalSuffixes,
        examples: targetEqualsSource.slice(0, 10)
      }
    },
    addressTerms,
    frequentBigrams: topN(bigramCounts, 40),
    frequentTrigrams: topN(trigramCounts, 25)
  };
}

function analyzeDigits(segment) {
  const sourceDigits = matches(stripProtectedTokens(segment.source), /\d+/g);
  const targetDigits = matches(stripProtectedTokens(segment.target), /\d+/g);
  const sameContent = sameMultiset(sourceDigits, targetDigits);
  const sameOrder = sourceDigits.join('\u0000') === targetDigits.join('\u0000');
  if (sameContent) {
    return {
      status: sameOrder ? 'match' : 'order-only',
      sourceDigits,
      targetDigits,
      missing: [],
      extra: [],
      explained: [],
      unexplainedMissing: [],
      unexplainedExtra: []
    };
  }
  const sourceCounts = countMap(sourceDigits);
  const targetCounts = countMap(targetDigits);
  const missing = [];
  const extra = [];
  for (const [value, count] of sourceCounts) {
    const targetCount = targetCounts.get(value) ?? 0;
    if (targetCount < count) missing.push({ value, count: count - targetCount });
  }
  for (const [value, count] of targetCounts) {
    const sourceCount = sourceCounts.get(value) ?? 0;
    if (sourceCount < count) extra.push({ value, count: count - sourceCount });
  }

  const targetLower = segment.target.toLowerCase();
  const sourceBraceValues = matches(segment.source, PLACEHOLDER_PATTERNS.brace).map((value) =>
    value.replace(/[{}]/g, '')
  );
  const chineseDigitCharacters = {
    0: ['零', '〇'],
    1: ['一', '壹'],
    2: ['二', '两', '贰', '貳'],
    3: ['三', '叁', '參'],
    4: ['四', '肆'],
    5: ['五', '伍'],
    6: ['六', '陆', '陸'],
    7: ['七', '柒'],
    8: ['八', '捌'],
    9: ['九', '玖']
  };
  const explained = [];
  for (const item of missing) {
    if (item.value === '0' && /zero|số không/i.test(targetLower)) {
      explained.push({ kind: 'missing', ...item, reason: 'number word in target' });
    }
  }
  for (const item of extra) {
    const digits = [...String(item.value)];
    const chineseNumeralExplained = digits.every((digit) =>
      (chineseDigitCharacters[digit] ?? []).some((character) => segment.source.includes(character))
    );
    const placeholderExplained = sourceBraceValues.some((value) => value.includes(String(item.value)));
    if (chineseNumeralExplained) {
      explained.push({ kind: 'extra', ...item, reason: 'Chinese numeral in source' });
    } else if (placeholderExplained) {
      explained.push({ kind: 'extra', ...item, reason: 'lost placeholder value' });
    }
  }
  const unexplainedMissing = missing.filter(
    (item) =>
      !explained.some(
        (entry) => entry.kind === 'missing' && entry.value === item.value && entry.count === item.count
      )
  );
  const unexplainedExtra = extra.filter(
    (item) =>
      !explained.some(
        (entry) => entry.kind === 'extra' && entry.value === item.value && entry.count === item.count
      )
  );
  return {
    status: 'content-mismatch',
    sourceDigits,
    targetDigits,
    missing,
    extra,
    explained,
    unexplainedMissing,
    unexplainedExtra
  };
}

function countMap(values) {
  const map = new Map();
  for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
  return map;
}

function isPunctuationOnly(text) {
  const trimmed = text.trim();
  return trimmed.length > 0 && /^[\p{P}\p{S}\s]+$/u.test(trimmed);
}

function lastKeySegment(key) {
  const raw = key.replace(/^"|"$/g, '');
  const parts = raw.split('.');
  if (parts.length === 1) return /^\d+$/.test(raw) ? 'numeric' : raw;
  const last = parts[parts.length - 1];
  return /^\d+$/.test(last) ? 'numeric' : last;
}

function buildTerminology(corpus) {
  const segments = corpus.segments;
  const capitalized = new Map();
  const families = new Map();

  for (const segment of segments) {
    const phrases = matches(
      segment.target,
      /\p{Lu}[\p{L}\p{M}\p{N}]*(?:\s+\p{Lu}[\p{L}\p{M}\p{N}]*){1,4}/gu
    );
    for (const phrase of phrases) {
      const words = tokenize(phrase);
      if (words.length < 2) continue;
      if (SENTENCE_STARTERS.has(words[0])) continue;
      const entry = capitalized.get(phrase) ?? { phrase, count: 0, examples: [] };
      entry.count += 1;
      if (entry.examples.length < 3 && !entry.examples.includes(truncate(segment.target))) {
        entry.examples.push(truncate(segment.target));
      }
      capitalized.set(phrase, entry);
    }

    const rawKey = segment.key.replace(/^"|"$/g, '');
    const family = rawKey.split('.')[0];
    if (!family) continue;
    const entry = families.get(family) ?? { family, segments: 0, examples: [] };
    entry.segments += 1;
    if (entry.examples.length < 3) {
      entry.examples.push({
        key: rawKey,
        source: truncate(segment.source, 120),
        target: truncate(segment.target, 120)
      });
    }
    families.set(family, entry);
  }

  return {
    schemaVersion: 1,
    generatedAt: corpus.generatedAt,
    method:
      'Frequency observations over the exported Vietnamese targets. Key families are derived from XLIFF resname prefixes. This is not a glossary and does not assert term equivalence.',
    caveats: [
      'Capitalized-phrase frequency includes sentence-initial noise that survived filtering; review before use.',
      'Key-family examples show actual segment renderings, not a canonical term translation.',
      'Frequency is not correctness. No observation here is approved terminology.'
    ],
    capitalizedPhrases: [...capitalized.values()]
      .filter((entry) => entry.count >= 2)
      .sort((left, right) => right.count - left.count || left.phrase.localeCompare(right.phrase))
      .slice(0, 50),
    keyFamilies: [...families.values()]
      .filter((entry) => entry.segments >= 2)
      .sort((left, right) => right.segments - left.segments || left.family.localeCompare(right.family))
      .slice(0, 40)
  };
}

function countValues(values) {
  const counts = {};
  for (const value of values) counts[value ?? 'null'] = (counts[value ?? 'null'] ?? 0) + 1;
  return counts;
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function buildCoverage(files, generatedAt) {
  const languages = readJson(LANGUAGES_REL);
  const perFile = {};
  for (const file of files) perFile[file.original] = fileStats(file.units);

  const repositoryExports = [];
  for (const directory of ['en', 'en-US', 'vi', 'vi-VN']) {
    const base = path.join(ROOT, 'data/crowdin', directory, 'data/source');
    if (!fs.existsSync(base)) continue;
    const textmapPath = path.join(base, 'StringCn_zh-Hans.textmap.json');
    const textmap = fs.existsSync(textmapPath) ? JSON.parse(fs.readFileSync(textmapPath, 'utf8')) : {};
    const textmapKeys = Object.keys(textmap);
    const textmapNonEmpty = textmapKeys.filter(
      (key) => typeof textmap[key] === 'string' && textmap[key].trim() !== ''
    ).length;
    const gameTableDir = path.join(base, 'game-tables/ScarletTide-ZeroEra-GameTables');
    let gameTableStrings = 0;
    let gameTableNonEmpty = 0;
    const gameTableFiles = [];
    if (fs.existsSync(gameTableDir)) {
      for (const fileName of fs.readdirSync(gameTableDir).sort()) {
        if (!fileName.endsWith('.json')) continue;
        const records = JSON.parse(fs.readFileSync(path.join(gameTableDir, fileName), 'utf8'));
        const list = Array.isArray(records) ? records : [records];
        let strings = 0;
        let nonEmpty = 0;
        for (const record of list) {
          for (const value of Object.values(record)) {
            if (typeof value === 'string') {
              strings += 1;
              if (value.trim() !== '') nonEmpty += 1;
            }
          }
        }
        gameTableStrings += strings;
        gameTableNonEmpty += nonEmpty;
        gameTableFiles.push({ file: fileName, strings, nonEmpty });
      }
    }
    repositoryExports.push({
      directory,
      textmap: {
        keys: textmapKeys.length,
        nonEmpty: textmapNonEmpty,
        sha256: fs.existsSync(textmapPath)
          ? createHash('sha256').update(fs.readFileSync(textmapPath)).digest('hex')
          : null
      },
      gameTables: {
        files: gameTableFiles,
        strings: gameTableStrings,
        nonEmpty: gameTableNonEmpty
      }
    });
  }

  for (const entry of repositoryExports) {
    const duplicate = repositoryExports.find(
      (candidate) =>
        candidate !== entry &&
        candidate.textmap.sha256 &&
        candidate.textmap.sha256 === entry.textmap.sha256
    );
    entry.duplicateOf = duplicate ? duplicate.directory : null;
  }

  const xliffTranslated = Object.values(perFile).reduce(
    (sum, stats) => sum + stats.translated + stats.final,
    0
  );
  const viTextmap = perFile['/StringCn_zh-Hans.textmap.json'];
  const viTextmapTranslated = viTextmap ? viTextmap.translated + viTextmap.final : 0;
  const viGameTables = Object.entries(perFile)
    .filter(([original]) => original !== '/StringCn_zh-Hans.textmap.json')
    .reduce((sum, [, stats]) => sum + stats.translated + stats.final, 0);
  const viExport = repositoryExports.find((entry) => entry.directory === 'vi-VN');
  const viApi = languages.project.targetLanguages.find((language) => language.crowdinId === 'vi');

  const crossChecks = [
    {
      check: 'XLIFF vi textmap translated segments equal repository vi textmap non-empty values',
      expected: viTextmapTranslated,
      observed: viExport?.textmap.nonEmpty ?? null,
      status: viExport && viExport.textmap.nonEmpty === viTextmapTranslated ? 'PASS' : 'MISMATCH'
    },
    {
      check: 'XLIFF vi total translated segments equal API translated phrase count',
      expected: xliffTranslated,
      observed: viApi?.phrases?.translated ?? null,
      status: viApi?.phrases?.translated === xliffTranslated ? 'PASS' : 'MISMATCH'
    },
    {
      check: 'XLIFF vi game-table translated segments equal repository vi game-table non-empty values',
      expected: viGameTables,
      observed: viExport?.gameTables.nonEmpty ?? null,
      status:
        viExport && viExport.gameTables.nonEmpty === viGameTables ? 'PASS' : 'MISMATCH'
    }
  ];

  return {
    schemaVersion: 1,
    generatedAt,
    description:
      'Coverage evidence from the API registry, the committed XLIFF export and the pruned repository locale exports. Exports are not a live API read.',
    inputs: {
      languages: LANGUAGES_REL,
      languagesSha256: sha256File(LANGUAGES_REL),
      xliff: XLIFF_REL,
      xliffSha256: sha256File(XLIFF_REL),
      textmap: TEXTMAP_REL,
      textmapSha256: sha256File(TEXTMAP_REL)
    },
    api: {
      projectId: languages.project.id,
      slug: languages.project.slug,
      apiVerifiedAt: languages.apiVerifiedAt,
      targetLanguages: languages.project.targetLanguages.map((language) => ({
        id: language.crowdinId,
        englishName: language.englishName,
        nativeName: language.nativeName,
        translationProgress: language.translationProgress,
        approvalProgress: language.approvalProgress,
        words: language.words,
        phrases: language.phrases,
        translationReady: language.translationReady,
        translationComplete: language.translationComplete
      }))
    },
    xliff: {
      targetLanguage: 'vi',
      perFile,
      totals: {
        units: Object.values(perFile).reduce((sum, stats) => sum + stats.units, 0),
        translated: Object.values(perFile).reduce((sum, stats) => sum + stats.translated, 0),
        final: Object.values(perFile).reduce((sum, stats) => sum + stats.final, 0),
        needsTranslation: Object.values(perFile).reduce(
          (sum, stats) => sum + stats.needsTranslation,
          0
        ),
        needsTranslationTargetEchoesSource: Object.values(perFile).reduce(
          (sum, stats) => sum + stats.needsTranslationTargetEchoesSource,
          0
        ),
        needsTranslationOtherTargets: Object.values(perFile).reduce(
          (sum, stats) => sum + stats.needsTranslationOtherTargets,
          0
        )
      }
    },
    repositoryExports,
    crossChecks,
    notes: [
      'Repository locale exports contain pruned translated values and are not live progress.',
      'The vi game-table export count differs from the XLIFF count; the XLIFF corpus is used for intelligence and the mismatch is retained as evidence.',
      'en and en-US exports are byte-identical; vi and vi-VN exports are byte-identical.'
    ]
  };
}

function buildCandidates(files, corpus) {
  const textmap = files.find((file) => file.original === '/StringCn_zh-Hans.textmap.json');
  if (!textmap) throw new Error('textmap file not found in XLIFF');
  const excluded = {
    units: textmap.units.length,
    notNeedsTranslation: 0,
    internalField: 0,
    debugOrPlaceholderKey: 0,
    invalidKey: 0,
    length: 0,
    multiline: 0,
    noHanSource: 0,
    invalidId: 0,
    duplicateKey: 0
  };
  const eligible = [];
  for (const unit of textmap.units) {
    if (unit.state !== 'needs-translation') {
      excluded.notNeedsTranslation += 1;
      continue;
    }
    if (!unit.resname) {
      excluded.invalidKey += 1;
      continue;
    }
    const rawKey = unit.resname.replace(/^"|"$/g, '');
    if (!rawKey) {
      excluded.invalidKey += 1;
      continue;
    }
    if (INTERNAL_FIELD.test(rawKey)) {
      excluded.internalField += 1;
      continue;
    }
    if (/comment|debug|test|tmp|dummy|placeholder/i.test(rawKey)) {
      excluded.debugOrPlaceholderKey += 1;
      continue;
    }
    const source = unit.source.trim();
    if (!source || charLength(source) < 2 || charLength(source) > 120) {
      excluded.length += 1;
      continue;
    }
    if (source.includes('\n')) {
      excluded.multiline += 1;
      continue;
    }
    if (!HAN_CHARACTER.test(source)) {
      excluded.noHanSource += 1;
      continue;
    }
    const id = Number(unit.id);
    if (!Number.isInteger(id) || id <= 0) {
      excluded.invalidId += 1;
      continue;
    }
    eligible.push({
      stringId: id,
      key: rawKey,
      source,
      snapshotState: unit.state,
      hasPlaceholders: Object.values(PLACEHOLDER_PATTERNS).some(
        (pattern) => matches(source, pattern).length > 0
      )
    });
  }
  eligible.sort(
    (left, right) =>
      Number(left.hasPlaceholders) - Number(right.hasPlaceholders) ||
      charLength(left.source) - charLength(right.source) ||
      left.key.localeCompare(right.key) ||
      left.stringId - right.stringId
  );

  const buckets = [
    {
      name: 'short-label',
      items: eligible.filter(
        (candidate) => !candidate.hasPlaceholders && charLength(candidate.source) <= 11
      )
    },
    {
      name: 'medium',
      items: eligible.filter(
        (candidate) =>
          !candidate.hasPlaceholders &&
          charLength(candidate.source) >= 12 &&
          charLength(candidate.source) <= 40
      )
    },
    {
      name: 'long',
      items: eligible.filter(
        (candidate) => !candidate.hasPlaceholders && charLength(candidate.source) >= 41
      )
    },
    {
      name: 'placeholder',
      items: eligible.filter((candidate) => candidate.hasPlaceholders)
    }
  ];
  const perBucket = Math.ceil(CANDIDATE_LIMIT / buckets.length);
  const unique = [];
  const seen = new Set();
  const bucketCounts = {};
  for (const bucket of buckets) {
    bucket.items.sort(
      (left, right) => left.key.localeCompare(right.key) || left.stringId - right.stringId
    );
    let added = 0;
    for (const candidate of bucket.items) {
      if (seen.has(candidate.key)) {
        excluded.duplicateKey += 1;
        continue;
      }
      seen.add(candidate.key);
      unique.push({ ...candidate, bucket: bucket.name });
      bucketCounts[bucket.name] = (bucketCounts[bucket.name] ?? 0) + 1;
      added += 1;
      if (added >= perBucket) break;
    }
  }
  if (unique.length < CANDIDATE_LIMIT) {
    const remaining = [...eligible].sort(
      (left, right) => left.key.localeCompare(right.key) || left.stringId - right.stringId
    );
    for (const candidate of remaining) {
      if (seen.has(candidate.key)) continue;
      seen.add(candidate.key);
      unique.push({ ...candidate, bucket: 'fill' });
      bucketCounts.fill = (bucketCounts.fill ?? 0) + 1;
      if (unique.length >= CANDIDATE_LIMIT) break;
    }
  }
  unique.sort(
    (left, right) => left.bucket.localeCompare(right.bucket) || left.key.localeCompare(right.key)
  );

  const pilotCandidates = eligible
    .filter(
      (candidate) =>
        !candidate.hasPlaceholders &&
        charLength(candidate.source) >= 8 &&
        charLength(candidate.source) <= 60
    )
    .sort(
      (left, right) =>
        charLength(left.source) - charLength(right.source) ||
        left.key.localeCompare(right.key) ||
        left.stringId - right.stringId
    )
    .slice(0, 20)
    .map((candidate) => ({ ...candidate, bucket: 'pilot-ready' }));

  return {
    schemaVersion: 1,
    generatedAt: corpus.generatedAt,
    targetLanguage: 'vi',
    description:
      'Snapshot candidates whose XLIFF target state is needs-translation. Candidate status must be verified against the live API before translation or upload.',
    caveat:
      'These are snapshot-derived suggestions, not approved work and not a claim that the string is still untranslated. Some strings may have been translated or approved after the export. The untranslated XLIFF target echoes Chinese source text, so state, not target emptiness, is used here.',
    selection: {
      sourceFile: '/StringCn_zh-Hans.textmap.json',
      rule:
        'XLIFF target state needs-translation; source contains Han characters; source length 2-120; excludes internal fields (Comment, ID, Icon, DataName, Effect, Cond, RereLevel) and debug/test/tmp/dummy/placeholder keys; 200 selected across short-label, medium, long and placeholder buckets by key; max 50 per bucket. Pilot-ready subset: placeholder-free, source length 8-60.',
      eligibleBeforeLimit: eligible.length,
      selected: unique.length,
      buckets: bucketCounts,
      pilotReady: pilotCandidates.length,
      excluded
    },
    pilotCandidates,
    candidates: unique
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildIntelligence({ now = new Date().toISOString() } = {}) {
  const xml = fs.readFileSync(path.join(ROOT, XLIFF_REL), 'utf8');
  const files = parseXliff(xml);
  const corpus = buildCorpus(files, now);
  return {
    corpus,
    metrics: buildMetrics(files, corpus),
    terminology: buildTerminology(corpus),
    coverage: buildCoverage(files, now),
    candidates: buildCandidates(files, corpus)
  };
}

function outputTargets() {
  return {
    corpus: path.join(ROOT, INTELLIGENCE_REL, 'vi-corpus.json'),
    metrics: path.join(ROOT, INTELLIGENCE_REL, 'vi-style-metrics.json'),
    terminology: path.join(ROOT, INTELLIGENCE_REL, 'vi-terminology-observations.json'),
    coverage: path.join(ROOT, INTELLIGENCE_REL, 'coverage.json'),
    candidates: path.join(ROOT, CANDIDATES_REL, CANDIDATE_FILE)
  };
}

function serialize(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function stableProjection(value) {
  const clone = JSON.parse(JSON.stringify(value));
  delete clone.generatedAt;
  return JSON.stringify(clone, null, 2);
}

export function writeIntelligence(outputs) {
  const targets = outputTargets();
  for (const directory of [path.join(ROOT, INTELLIGENCE_REL), path.join(ROOT, CANDIDATES_REL)]) {
    fs.mkdirSync(directory, { recursive: true });
  }
  for (const [key, filePath] of Object.entries(targets)) {
    fs.writeFileSync(filePath, serialize(outputs[key]));
  }
  return targets;
}

export function checkIntelligence(outputs) {
  const targets = outputTargets();
  const failures = [];
  for (const [key, filePath] of Object.entries(targets)) {
    if (!fs.existsSync(filePath)) {
      failures.push({ file: path.relative(ROOT, filePath), reason: 'missing' });
      continue;
    }
    const existing = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (stableProjection(existing) !== stableProjection(outputs[key])) {
      failures.push({ file: path.relative(ROOT, filePath), reason: 'content drift' });
    }
  }
  return failures;
}

async function main() {
  const check = process.argv.includes('--check');
  const outputs = buildIntelligence();
  const summary = {
    segments: outputs.corpus.segments.length,
    metrics: {
      placeholderMismatches: outputs.metrics.technical.placeholderMismatches,
      digitMismatches: outputs.metrics.technical.digitMismatches
    },
    candidates: outputs.candidates.selection.selected,
    crossChecks: outputs.coverage.crossChecks.map((check) => ({
      check: check.check,
      status: check.status,
      expected: check.expected,
      observed: check.observed
    }))
  };

  if (check) {
    const failures = checkIntelligence(outputs);
    if (failures.length > 0) {
      console.error('INTELLIGENCE_CHECK_FAIL', JSON.stringify({ failures }, null, 2));
      process.exitCode = 1;
      return;
    }
    console.log('INTELLIGENCE_CHECK_PASS', JSON.stringify(summary, null, 2));
    return;
  }

  const targets = writeIntelligence(outputs);
  console.log(
    'INTELLIGENCE_BUILT',
    JSON.stringify(
      {
        summary,
        outputs: Object.fromEntries(
          Object.entries(targets).map(([key, filePath]) => [key, path.relative(ROOT, filePath)])
        )
      },
      null,
      2
    )
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
