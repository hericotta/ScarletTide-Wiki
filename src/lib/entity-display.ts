export const ENTITY_CATEGORIES = [
  'character',
  'tide-scar',
  'skill',
  'resonance',
  'item',
  'equipment',
  'enemy'
] as const;

export type EntityCategory = (typeof ENTITY_CATEGORIES)[number];

type PlaceholderConfig = {
  icon: string;
  accent: string;
  glow: string;
  label: string;
};

export const ENTITY_PLACEHOLDERS: Record<EntityCategory, PlaceholderConfig> = {
  character: {
    icon: 'users',
    accent: 'border-ember-500/40 bg-ember-500/10 text-ember-300',
    glow: 'from-ember-500/20',
    label: 'Character'
  },
  'tide-scar': {
    icon: 'layers',
    accent: 'border-gold-500/40 bg-gold-500/10 text-gold-300',
    glow: 'from-gold-500/20',
    label: 'Tidemark'
  },
  skill: {
    icon: 'sparkles',
    accent: 'border-sky-500/40 bg-sky-500/10 text-sky-500',
    glow: 'from-sky-500/20',
    label: 'Skill'
  },
  resonance: {
    icon: 'star',
    accent: 'border-violet-500/40 bg-violet-500/10 text-violet-500',
    glow: 'from-violet-500/20',
    label: 'Resonance'
  },
  item: {
    icon: 'package',
    accent: 'border-jade-500/40 bg-jade-500/10 text-jade-400',
    glow: 'from-jade-500/20',
    label: 'Item'
  },
  equipment: {
    icon: 'sword',
    accent: 'border-jade-500/40 bg-jade-500/10 text-jade-400',
    glow: 'from-jade-500/20',
    label: 'Equipment'
  },
  enemy: {
    icon: 'skull',
    accent: 'border-ember-500/40 bg-ember-500/10 text-ember-300',
    glow: 'from-ember-500/20',
    label: 'Enemy'
  }
};

export function placeholderFor(category: string | null | undefined): PlaceholderConfig {
  return ENTITY_PLACEHOLDERS[category as EntityCategory] ?? ENTITY_PLACEHOLDERS.item;
}
