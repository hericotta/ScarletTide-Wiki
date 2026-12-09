<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, storyKindLabel, translationSourceLabel } from '#lib/format';
  import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';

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

<Breadcrumbs
  {locale}
  items={[
    { label: t(locale, 'story.title'), href: '/story' },
    { label: title.text ?? t(locale, 'story.title') }
  ]}
/>

<div class="space-y-4">
  <section class="space-y-4">
    <div class="panel p-5">
      <DetailHeader
        kicker={storyKindLabel(locale, entry.kind)}
        title={title.text ?? t(locale, 'story.title')}
        fallback={title.fallback}
        description={entry.section}
        chips={[
          ...(hasVi
            ? [{ label: 'VI', tone: 'jade' as const, title: translationSourceLabel(locale, entry.titleValue?.viSource ?? entry.textValue?.viSource) }]
            : [{ label: t(locale, 'common.missingVi'), tone: 'missing' as const }]),
          ...(hasEn
            ? [{ label: 'EN', tone: 'jade' as const, title: translationSourceLabel(locale, entry.titleValue?.enSource ?? entry.textValue?.enSource) }]
            : [{ label: t(locale, 'common.missingEn'), tone: 'missing' as const }])
        ]}
      />
    </div>

    {#if body.text}
      <section class="surface-light rounded-md border p-5">
        <h2 class="section-title mb-3">{t(locale, 'common.description')}</h2>
        <div class="prose-data whitespace-pre-wrap text-[13px] leading-6">{body.text}{#if body.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</div>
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
              <span class="text-[12px] text-ink-100">{display(hero.name, locale).text ?? t(locale, 'characters.title')}</span>
            </a>
          {/each}
        </div>
      </section>
    {/if}
  </section>
</div>
