<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, storyKindLabel, translationSourceLabel } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let entry = $derived(data.entry);
  let title = $derived(display(entry.titleValue, locale));
  let body = $derived(display(entry.textValue, locale));
  let hasVi = $derived(Boolean(entry.titleValue?.vi || entry.textValue?.vi || entry.lines.some((line: any) => line.textValue?.vi)));
  let hasEn = $derived(Boolean(entry.titleValue?.en || entry.textValue?.en || entry.lines.some((line: any) => line.textValue?.en)));

  function heroFor(line: any): any {
    if (line.heroId === undefined || line.heroId === null) return null;
    return entry.heroes.find((hero: any) => String(hero.id) === String(line.heroId)) ?? null;
  }
</script>

<svelte:head><title>{title.text ?? `Story #${entry.id}`} · {t(locale, 'story.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/story" class="hover:text-ink-200">{t(locale, 'story.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="truncate text-ink-300">{title.text ?? entry.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="space-y-4">
    <div class="panel p-5">
      <div class="flex flex-wrap items-center gap-2">
        <span class="chip chip-gold">{storyKindLabel(locale, entry.kind)}</span>
        <span class="chip">ID {entry.id}</span>
        {#if entry.subtitle}<span class="chip font-mono">{entry.subtitle}</span>{/if}
        {#if title.fallback}<span class="chip chip-missing">ZH</span>{/if}
      </div>
      <h1 class="mt-3 text-2xl font-semibold leading-8 text-ink-100">{title.text ?? `Story #${entry.id}`}</h1>
      <p class="mt-1 text-[11px] text-ink-500">{entry.section}</p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        {#if hasVi}
          <span class="chip chip-jade" title={translationSourceLabel(locale, entry.titleValue?.viSource ?? entry.textValue?.viSource)}>VI</span>
        {:else}
          <span class="chip chip-missing">{t(locale, 'common.missingVi')}</span>
        {/if}
        {#if hasEn}
          <span class="chip chip-jade" title={translationSourceLabel(locale, entry.titleValue?.enSource ?? entry.textValue?.enSource)}>EN</span>
        {:else}
          <span class="chip chip-missing">{t(locale, 'common.missingEn')}</span>
        {/if}
      </div>
    </div>

    {#if body.text}
      <section class="panel p-5">
        <h2 class="section-title mb-3">{t(locale, 'common.description')}</h2>
        <div class="prose-data whitespace-pre-wrap text-[13px] leading-6 text-ink-300">{body.text}{#if body.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</div>
      </section>
    {/if}

    {#if entry.lines.length}
      <section>
        <h2 class="section-title mb-2">{t(locale, 'story.lines')} · {entry.lines.length}</h2>
        <div class="space-y-2">
          {#each entry.lines as line}
            {@const hero = heroFor(line)}
            {@const lineText = display(line.textValue, locale)}
            <div class="panel-flat p-3">
              <div class="mb-1 flex flex-wrap items-center gap-2 text-[10px]">
                {#if hero}
                  <a href={hero.path} class="link-muted">{display(hero.name, locale).text ?? `Hero #${hero.id}`}</a>
                {:else if line.label}
                  <span class="text-ink-400">{line.label}</span>
                {/if}
                {#if line.heroId !== undefined}<span class="font-mono text-ink-600">hero {line.heroId}</span>{/if}
                {#if line.offset !== undefined}<span class="text-ink-600">offset {line.offset}</span>{/if}
                {#if line.id !== undefined}<span class="ml-auto font-mono text-ink-600">#{line.id}</span>{/if}
              </div>
              <p class="whitespace-pre-wrap text-[13px] leading-6 text-ink-200">{lineText.text ?? '—'}{#if lineText.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</p>
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if entry.heroes.length}
      <section>
        <h2 class="section-title mb-2">{t(locale, 'story.heroes')}</h2>
        <div class="flex flex-wrap gap-2">
          {#each entry.heroes as hero}
            <a href={hero.path} class="panel-flat flex items-center gap-2 px-3 py-2 transition hover:border-gold-500/40">
              <Icon name="users" size={14} />
              <span class="text-[12px] text-ink-100">{display(hero.name, locale).text ?? `Hero #${hero.id}`}</span>
              <span class="font-mono text-[10px] text-ink-600">#{hero.id}</span>
            </a>
          {/each}
        </div>
      </section>
    {/if}

    <section>
      <h2 class="section-title mb-2">{t(locale, 'common.rawData')}</h2>
      <JsonBlock value={entry.raw} {locale} label={`${entry.kind} #${entry.id} · raw JSON`} />
    </section>
  </section>

  <aside class="space-y-3">
    <Provenance entity={entry} {locale} />
    <section class="panel-flat p-3">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'story.sourceComment')}</h3>
      <p class="whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{entry.comment ?? '—'}</p>
    </section>
    <section class="panel-flat p-3">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'common.notes')}</h3>
      <ul class="space-y-2 text-[11px] leading-5 text-ink-400">
        <li>{t(locale, 'story.localeNote')}</li>
        <li>{t(locale, 'story.translationPriority')}</li>
        <li>{t(locale, 'common.raw')}: <span class="font-mono">{entry.raw?.TitleKey ?? entry.raw?.TextKey ?? entry.raw?.Text ?? '—'}</span></li>
      </ul>
    </section>
  </aside>
</div>
