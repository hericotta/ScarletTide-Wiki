import type { TranslationKey } from './i18n';

export type NavItem = {
  key: TranslationKey;
  href: string;
  icon: string;
  tone?: 'ember' | 'gold';
};

export type NavSection = {
  key: TranslationKey;
  items: NavItem[];
};

export const exploreNav: NavItem[] = [
  { key: 'nav.home', href: '/', icon: 'home' },
  { key: 'nav.characters', href: '/characters', icon: 'users' },
  { key: 'nav.tidemarks', href: '/tide-scars', icon: 'layers' },
  { key: 'nav.equipment', href: '/equipment', icon: 'sword' },
  { key: 'nav.items', href: '/items', icon: 'package' },
  { key: 'nav.enemies', href: '/enemies', icon: 'skull' },
  { key: 'nav.buffs', href: '/buffs', icon: 'shield' },
  { key: 'nav.drops', href: '/drops', icon: 'gift' },
  { key: 'nav.recipes', href: '/recipes', icon: 'flask' },
  { key: 'nav.story', href: '/story', icon: 'book' }
];

export const referenceNav: NavItem[] = [
  { key: 'nav.search', href: '/search', icon: 'search' },
  { key: 'nav.database', href: '/database', icon: 'database' },
  { key: 'nav.admin', href: '/admin', icon: 'activity' }
];

export const navSections: NavSection[] = [
  { key: 'nav.section.explore', items: exploreNav },
  { key: 'nav.section.reference', items: referenceNav }
];

export function isActiveRoute(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
