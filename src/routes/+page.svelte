<script lang="ts">
  import { t, tf, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber, typeLabel, typeTone } from '#lib/format';
  import StatCard from '#lib/components/StatCard.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let meta = $derived(data.meta);
  let modules = $derived(meta.modules.filter((module: any) => module.key !== 'search'));
  let vi = $derived(meta.localization.vi);
  let coverage = $derived(((vi.usableKeys / vi.matchedKeys) * 100).toFixed(1));
  let moduleIcons: Record<string, string> = {
    characters: 'users',
    'tide-scars': 'layers',
    skills: 'sparkles',
    equipment: 'sword',
    items: 'package',
    enemies: 'skull',
    buffs: 'shield',
    drops: 'gift',
    recipes: 'flask',
    story: 'book'
  };
</script>

<svelte:head>
  <title>{t(locale, 'home.title')} · {t(locale, 'site.subtitle')}</title>
</svelte:head>

<section class="relative overflow-hidden rounded-2xl border border-ink-700/70 bg-ink-900/60 p-5 shadow-(--shadow-panel) sm:p-7">
  <div class="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_280px_at_85%_-20%,rgba(196,29,59,0.24),transparent_65%),radial-gradient(500px_240px_at_5%_120%,rgba(255,90,116,0.10),transparent_70%)]"></div>
  <div class="relative">
    <p class="kicker">{t(locale, 'home.kicker')}</p>
    <div class="mt-2 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div class="max-w-3xl">
        <h1 class="text-3xl font-semibold tracking-tight text-ink-100 sm:text-4xl">{t(locale, 'home.title')}</h1>
        <p class="mt-2 text-sm leading-6 text-ink-300">{t(locale, 'home.desc')}</p>
      </div>
      <form action="/search" method="GET" class="flex w-full max-w-md gap-2">
        <div class="relative flex-1">
          <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500"><Icon name="search" size={16} /></span>
          <input class="input h-10 pl-9" name="q" placeholder={t(locale, 'search.placeholder')} aria-label={t(locale, 'search.title')} />
        </div>
        <button class="btn btn-primary h-10" type="submit">{t(locale, 'search.submit')}</button>
      </form>
    </div>

    <div class="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
      <StatCard label={t(locale, 'home.records')} value={formatNumber(meta.counts.tableRecords)} hint={tf(locale, 'home.tablesHint', { count: meta.counts.tables })} icon="database" />
      <StatCard label={t(locale, 'home.tables')} value={meta.counts.tables} hint={t(locale, 'home.jsonArrays')} icon="table" tone="gold" />
      <StatCard label={t(locale, 'home.languages')} value="3" hint="VI · ZH · EN" icon="translate" tone="jade" />
      <StatCard label={t(locale, 'home.viCoverage')} value={`${coverage}%`} hint={`${formatNumber(vi.usableKeys)} / ${formatNumber(vi.matchedKeys)} ${t(locale, 'home.keys')}`} icon="translate" />
      <div class="col-span-2 sm:col-span-1 [&>div]:h-full">
        <StatCard label={t(locale, 'home.verifiedMedia')} value="0" hint={t(locale, 'home.slotsRegistered')} icon="image" tone="ember" />
      </div>
    </div>
  </div>
</section>

<div class="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
  <div class="space-y-5">
    <section>
      <div class="mb-3 flex items-center justify-between">
        <h2 class="section-title">{t(locale, 'home.modules')}</h2>
        <span class="text-[11px] text-ink-500">{tf(locale, 'home.modulesCount', { count: modules.length })}</span>
      </div>
      <div class="grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
        {#each modules as module}
          <a href={module.href} class="group panel-flat flex items-start gap-3 p-3.5 transition hover:border-ink-500 hover:bg-ink-850">
            <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-ink-600 bg-ink-800 text-gold-400 transition group-hover:border-gold-500/40">
              <Icon name={moduleIcons[module.key] ?? 'grid'} size={17} />
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="text-sm font-medium text-ink-100">{t(locale, `module.${module.key}` as any)}</span>
                <span class="font-mono text-[11px] text-ink-500">{formatNumber(module.count)}</span>
              </span>
              <span class="mt-0.5 block text-[11px] leading-4 text-ink-400">{t(locale, `module.${module.key}.desc` as any)}</span>
            </span>
          </a>
        {/each}
      </div>
    </section>

    <section>
      <div class="mb-3 flex items-center justify-between">
        <h2 class="section-title">{t(locale, 'home.featuredCharacters')}</h2>
        <a href="/characters" class="text-[11px] text-gold-400 hover:text-gold-300">{t(locale, 'common.viewAll')} →</a>
      </div>
      <div class="grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
        {#each data.characters as character}
          {@const name = displayName(character, locale)}
          <a href={character.path} class="group panel-flat flex items-center gap-3 p-3 transition hover:border-ember-500/40">
            <span class="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-ember-500/30 bg-gradient-to-br from-ember-500/20 to-ember-400/5 text-lg font-semibold text-ember-200">
              {(name.text ?? '?').slice(0, 1)}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-2">
                <span class="truncate text-sm font-medium text-ink-100">{name.text ?? `Hero #${character.id}`}</span>
                {#if name.fallback}<span class="text-[9px] text-ink-500">ZH</span>{/if}
              </span>
              <span class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-400">
                <span class="chip chip-ember">{character.rareLevel ?? '—'}★</span>
                <span>{character.dataName ?? `#${character.id}`}</span>
              </span>
              <span class="mt-1 flex gap-2 text-[10px] text-ink-500">
                <span>{character.counts.skills} {t(locale, 'characters.skills')}</span>
                <span>·</span>
                <span>{character.counts.subcards} {t(locale, 'characters.subcards')}</span>
                <span>·</span>
                <span>{character.counts.levels} {t(locale, 'characters.levels')}</span>
              </span>
            </span>
            <Icon name="arrow-right" size={14} className="text-ink-600 transition group-hover:text-ember-400" />
          </a>
        {/each}
      </div>
    </section>

    <section>
      <div class="mb-3 flex items-center justify-between">
        <h2 class="section-title">{t(locale, 'home.latestStory')}</h2>
        <a href="/story" class="text-[11px] text-gold-400 hover:text-gold-300">{t(locale, 'common.viewAll')} →</a>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'story.section')}</th><th>{t(locale, 'common.type')}</th></tr></thead>
          <tbody>
            {#each data.story as entry}
              {@const storyTitle = display(entry.titleValue, locale)}
              <tr>
                <td class="font-mono text-[11px] text-ink-500">{entry.id}</td>
                <td><a href={entry.path} class="link">{storyTitle.text ?? entry.title}</a>{#if storyTitle.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</td>
                <td class="text-[11px] text-ink-400">{entry.section ?? entry.kind}</td>
                <td><span class={`chip ${typeTone('story')}`}>{typeLabel(locale, 'story')}</span></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  </div>

  <aside class="space-y-4">
    <section class="panel p-4">
      <div class="flex items-center gap-2">
        <span class="grid h-7 w-7 place-items-center rounded-md border border-jade-500/30 bg-jade-500/5 text-jade-400"><Icon name="check" size={14} /></span>
        <h2 class="text-sm font-semibold text-ink-100">{t(locale, 'home.sourceStatus')}</h2>
      </div>
      <div class="mt-3 space-y-2 text-[11px]">
        <div class="flex items-center justify-between gap-2 border-b border-ink-800/80 pb-2">
          <span class="text-ink-400">{t(locale, 'home.gameTables')}</span>
          <span class="chip chip-jade">{t(locale, 'common.verified')}</span>
        </div>
        <div class="flex items-center justify-between gap-2 border-b border-ink-800/80 pb-2">
          <span class="text-ink-400">{t(locale, 'home.chineseTextmap')}</span>
          <span class="chip chip-jade">{formatNumber(meta.localization.zhRawKeys)} {t(locale, 'home.keys')}</span>
        </div>
        <div class="flex items-center justify-between gap-2 border-b border-ink-800/80 pb-2">
          <span class="text-ink-400">{t(locale, 'home.vietnameseXliff')}</span>
          <span class="chip chip-gold">{coverage}% {t(locale, 'home.usable')}</span>
        </div>
        <div class="flex items-center justify-between gap-2 border-b border-ink-800/80 pb-2">
          <span class="text-ink-400">{t(locale, 'home.itemCatalog')}</span>
          <span class="chip">{meta.counts.items} {t(locale, 'common.records')}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-400">{t(locale, 'home.verifiedMedia')}</span>
          <span class="chip chip-ember">0 / 428</span>
        </div>
      </div>
      <a href="/admin" class="btn btn-ghost mt-3 w-full justify-between text-[11px]">
        {t(locale, 'home.openAdmin')}
        <Icon name="arrow-right" size={13} />
      </a>
    </section>

    <section class="panel p-4">
      <div class="flex items-center gap-2">
        <span class="grid h-7 w-7 place-items-center rounded-md border border-gold-500/30 bg-gold-500/5 text-gold-400"><Icon name="alert" size={14} /></span>
        <h2 class="text-sm font-semibold text-ink-100">{t(locale, 'home.dataNotes')}</h2>
      </div>
      <ul class="mt-3 space-y-2 text-[11px] leading-4 text-ink-400">
        <li class="flex gap-2"><span class="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold-400"></span><span>{tf(locale, 'home.noteMissingVi', { count: vi.missingKeys.toLocaleString() })}</span></li>
        <li class="flex gap-2"><span class="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold-400"></span><span>{tf(locale, 'home.noteConflicts', { conflicts: vi.conflicts, context: vi.contextKeys.toLocaleString() })}</span></li>
        <li class="flex gap-2"><span class="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold-400"></span><span>{t(locale, 'home.noteItemIds')}</span></li>
        <li class="flex gap-2"><span class="mt-1 h-1 w-1 shrink-0 rounded-full bg-gold-400"></span><span>{t(locale, 'home.noteMedia')}</span></li>
      </ul>
      <p class="mt-3 border-t border-ink-800/80 pt-3 text-[10px] leading-4 text-ink-500">{t(locale, 'home.sourceNote')}</p>
    </section>
  </aside>
</div>
