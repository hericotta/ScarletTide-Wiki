<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let meta = $derived(data.meta);

  const primaryModules = new Set([
    'characters',
    'tidemarks',
    'equipment',
    'items',
    'enemies',
    'story'
  ]);
  const moduleIcons: Record<string, string> = {
    characters: 'users',
    tidemarks: 'layers',
    equipment: 'sword',
    items: 'package',
    enemies: 'skull',
    story: 'book'
  };
  let modules = $derived(
    meta.modules.filter((module: any) => primaryModules.has(module.key))
  );
</script>

<svelte:head>
  <title>{t(locale, 'home.title')} · {t(locale, 'site.subtitle')}</title>
</svelte:head>

<section class="zr-hero zr-enter p-5 sm:p-7">
  <div class="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_280px_at_85%_-20%,rgb(196_29_59/0.22),transparent_65%),radial-gradient(500px_240px_at_5%_120%,rgb(226_51_79/0.08),transparent_70%)]"></div>
  <div class="relative">
    <p class="kicker">{t(locale, 'home.kicker')}</p>
    <div class="mt-2 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div class="max-w-3xl">
        <h1 class="font-display text-3xl leading-tight tracking-tight text-ink-100 sm:text-4xl">
          {t(locale, 'home.title')}
        </h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-ink-300">{t(locale, 'home.desc')}</p>
      </div>
      <form action="/search" method="GET" class="flex w-full max-w-md gap-2" role="search">
        <div class="relative min-w-0 flex-1">
          <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500">
            <Icon name="search" size={16} />
          </span>
          <input
            class="input h-10 pl-9"
            name="q"
            placeholder={t(locale, 'search.placeholder')}
            aria-label={t(locale, 'search.title')}
          />
        </div>
        <button class="btn btn-primary h-10 shrink-0" type="submit">{t(locale, 'search.submit')}</button>
      </form>
    </div>
  </div>
</section>

<nav class="mt-5" aria-label={t(locale, 'nav.section.explore')}>
  <div class="mb-3 flex items-center justify-between gap-2">
    <h2 class="section-title">{t(locale, 'nav.section.explore')}</h2>
  </div>
  <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
    {#each modules as module}
      <a
        href={module.href}
        class="group flex min-w-0 items-center gap-2.5 rounded-md border border-ink-700/70 bg-ink-900/60 p-3 transition hover:border-ember-500/40 hover:bg-ink-850"
      >
        <span class="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-ink-600 bg-ink-800 text-ember-300 transition group-hover:border-ember-500/50">
          <Icon name={moduleIcons[module.key] ?? 'grid'} size={16} />
        </span>
        <span class="min-w-0 truncate text-[12px] font-medium text-ink-100">
          {t(locale, `module.${module.key}` as any)}
        </span>
      </a>
    {/each}
  </div>
</nav>
