<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import type { LanguageOption } from '#lib/languages';
  import Icon from './Icon.svelte';
  import LanguageSelector from './LanguageSelector.svelte';
  import GlobalSearch from './GlobalSearch.svelte';

  let {
    locale,
    languages = [],
    mobileOpen = false,
    onmenu = () => {}
  }: {
    locale: Locale;
    languages?: LanguageOption[];
    mobileOpen?: boolean;
    onmenu?: () => void;
  } = $props();

</script>

<header class="sticky top-0 z-20 border-b border-ink-700/60 bg-ink-950/80 shadow-(--shadow-nav) backdrop-blur-xl">
  <div class="flex h-14 items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
    <button
      class="rounded-md p-2 text-ink-300 hover:bg-ink-800 hover:text-ink-100 lg:hidden"
      onclick={onmenu}
      aria-label={t(locale, 'nav.menu')}
      aria-expanded={mobileOpen}
      aria-controls="app-sidebar"
    >
      <Icon name="menu" size={20} />
    </button>

    <GlobalSearch {locale} />

      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
      <a href="/admin" class="hidden items-center gap-1.5 rounded-md border border-jade-500/30 bg-jade-500/5 px-2.5 py-1.5 text-[11px] text-jade-400 hover:border-jade-500/60 sm:flex">
        <span class="h-1.5 w-1.5 rounded-full bg-jade-400"></span>
        {t(locale, 'common.verified')}
      </a>
      <LanguageSelector {locale} {languages} />
    </div>
  </div>
</header>
