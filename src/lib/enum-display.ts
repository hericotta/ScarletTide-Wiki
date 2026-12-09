import { t, type Locale, type TranslationKey } from './i18n';

/**
 * Verified presentation mapping for coded values shown in the UI. Raw ids
 * stay in the data and in filter values; only the display text is mapped.
 *
 * Verified sources (repo-local, 2026-12-09):
 * - Equipment positions 8–13: cross-tab of normalized `equipment.json`
 *   (position ↔ icon suffix cap/choker/top/shorts/socks/shoes) combined with
 *   `UI.Equip.Slot.*` names in `data/source/StringCn_zh-Hans.textmap.json`
 *   (Headwear 头饰, Neck 颈饰, Top 上装, Bottom 下装, Legwear 腿饰, Shoes 鞋).
 * - Skill types: `SkillType*` TextMap keys (Attack 伤害技能, Heal 回复技能,
 *   Auxiliary 辅助技能, Defense 防御技能).
 * - Item types: category tokens produced by the data build from source
 *   ItemDB table names; labels are UI-authored category words.
 *
 * Enemy element/career ids, stage type/hard/consume ids, numeric source-item
 * types and recipe life-skill types have NO verified id→name source in the
 * repo. They resolve to explicit generic fallbacks — never guessed names.
 */
export const EQUIPMENT_POSITIONS: Record<number, TranslationKey> = {
  8: 'equipPos.headwear',
  9: 'equipPos.neck',
  10: 'equipPos.top',
  11: 'equipPos.bottom',
  12: 'equipPos.legwear',
  13: 'equipPos.shoes'
};

export function equipmentPositionLabel(locale: Locale, position: number | string | null | undefined): string {
  const key = position === null || position === undefined ? undefined : EQUIPMENT_POSITIONS[Number(position)];
  return key ? t(locale, key) : t(locale, 'equipPos.unknown');
}

export const SKILL_TYPES: Record<string, TranslationKey> = {
  SkillTypeAttack: 'skillType.attack',
  SkillTypeHeal: 'skillType.heal',
  SkillTypeAuxiliary: 'skillType.auxiliary',
  SkillTypeDefense: 'skillType.defense'
};

export function skillTypeLabel(locale: Locale, type: string | null | undefined): string {
  const key = type ? SKILL_TYPES[type] : undefined;
  return key ? t(locale, key) : t(locale, 'skillType.unknown');
}

export const ITEM_TYPES: Record<string, TranslationKey> = {
  Material: 'itemType.material',
  EquipName: 'itemType.equipName',
  Blueprintname: 'itemType.blueprint',
  Expitem: 'itemType.expItem',
  SubCardName: 'itemType.subCard',
  Resource: 'itemType.resource',
  Useable: 'itemType.usable',
  Medic: 'itemType.medic',
  Food: 'itemType.food',
  Box: 'itemType.box',
  Exp: 'itemType.exp'
};

export function itemTypeLabel(locale: Locale, type: string | null | undefined): string {
  const key = type ? ITEM_TYPES[type] : undefined;
  return key ? t(locale, key) : t(locale, 'itemType.unknown');
}

/**
 * Presentation resolver for search-index subtitles (e.g.
 * "SkillTypeAttack · Rydon_Attack_1"). Known enum-token segments are
 * localized; all other segments pass through unchanged. Index/API data is
 * never modified — this runs only where subtitles are displayed.
 */
export function localizeSearchSubtitle(locale: Locale, subtitle: string | null | undefined): string {
  if (!subtitle) return '';
  return subtitle
    .split(' · ')
    .map((segment) => {
      if (SKILL_TYPES[segment]) return skillTypeLabel(locale, segment);
      if (ITEM_TYPES[segment]) return itemTypeLabel(locale, segment);
      return segment;
    })
    .join(' · ');
}

/**
 * Replace known enum tokens anywhere in displayed prose (search excerpts
 * embed the raw subtitle at the start of the index text). Unknown tokens
 * pass through untouched; index/API data is never modified.
 */
export function localizeEnumTokens(locale: Locale, text: string | null | undefined): string {
  if (!text) return '';
  let result = text;
  for (const token of Object.keys(SKILL_TYPES)) {
    result = result.split(token).join(skillTypeLabel(locale, token));
  }
  for (const token of Object.keys(ITEM_TYPES)) {
    result = result.split(token).join(itemTypeLabel(locale, token));
  }
  return result;
}

/** Element ids (1–5) have no verified id→name mapping in the repo yet. */
export function enemyElementLabel(locale: Locale, _id: number | string | null | undefined): string {
  void _id;
  return t(locale, 'enemies.elementUnknown');
}

/** Career ids (1–4) have no verified id→name mapping in the repo yet. */
export function enemyCareerLabel(locale: Locale, _id: number | string | null | undefined): string {
  void _id;
  return t(locale, 'enemies.careerUnknown');
}

export function stageTypeLabel(locale: Locale, _id: number | string | null | undefined): string {
  void _id;
  return t(locale, 'stage.typeUnknown');
}

export function stageHardLabel(locale: Locale, _id: number | string | null | undefined): string {
  void _id;
  return t(locale, 'stage.difficultyUnknown');
}

export function stageConsumeTypeLabel(locale: Locale, _id: number | string | null | undefined): string {
  void _id;
  return t(locale, 'stage.consumeUnknown');
}

export function lifeSkillTypeLabel(locale: Locale, _id: number | string | null | undefined): string {
  void _id;
  return t(locale, 'recipes.lifeSkillUnknown');
}
