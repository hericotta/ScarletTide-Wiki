<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let skill = $derived(data.skill);
  let name = $derived(displayName(skill, locale));
  let description = $derived(display(skill.description, locale));
</script>

<svelte:head><title>{name.text ?? `Skill #${skill.id}`} · {t(locale, 'skills.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/skills" class="hover:text-ink-200">{t(locale, 'skills.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? skill.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `Skill #${skill.id}`}</h1>
      {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
      <span class="chip chip-gold">ID {skill.id}</span>
      {#if skill.isUltimate}<span class="chip chip-ember">ultimate</span>{/if}
    </div>
    <div class="mt-2 flex flex-wrap gap-2 text-[11px] text-ink-400">
      <span class="chip">{skill.type ?? '—'}</span>
      <span class="chip">CD {skill.cd ?? '—'}</span>
      {#if skill.dataName}<span class="chip font-mono">{skill.dataName}</span>{/if}
    </div>
    <p class="mt-4 whitespace-pre-wrap text-[13px] leading-6 text-ink-300">
      {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
    </p>

    <div class="mt-5 border-t border-ink-800/80 pt-4">
      <h2 class="section-title mb-2">{t(locale, 'skills.owners')}</h2>
      {#if skill.heroes.length}
        <div class="flex flex-wrap gap-2">
          {#each skill.heroes as hero}
            {@const heroName = displayName(hero, locale)}
            <a href={hero.path} class="panel-flat flex items-center gap-2 px-3 py-2 text-[12px] text-ink-200 hover:border-gold-500/40">
              <span class="grid h-6 w-6 place-items-center rounded bg-ember-500/10 text-[10px] text-ember-300">{(heroName.text ?? '?').slice(0, 1)}</span>
              {heroName.text ?? `Hero #${hero.id}`}
            </a>
          {/each}
        </div>
      {:else}
        <EmptyState icon="users" title={t(locale, 'skills.noOwners')} />
      {/if}
    </div>

    <div class="mt-5">
      <JsonBlock value={skill.raw} {locale} label={`Skill #${skill.id} · raw JSON`} />
    </div>
  </section>

  <aside class="space-y-3">
    <Provenance entity={skill} {locale} />
    <section class="panel-flat p-3 text-[11px] text-ink-400">
      <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">{t(locale, 'skills.icon')}</h3>
      <p class="font-mono text-[11px] text-ink-300">{skill.icon ?? '—'}</p>
      <p class="mt-1 font-mono text-[10px] text-ink-500">{skill.icon2 ?? ''}</p>
    </section>
  </aside>
</div>
