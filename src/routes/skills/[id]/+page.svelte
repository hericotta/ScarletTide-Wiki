<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName } from '#lib/format';
  import { skillTypeLabel } from '#lib/enum-display';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let skill = $derived(data.skill);
  let name = $derived(displayName(skill, locale));
  let description = $derived(display(skill.description, locale));
</script>

<svelte:head><title>{name.text ?? `Skill #${skill.id}`} · {t(locale, 'skills.title')}</title></svelte:head>

<DetailBreadcrumb items={[{ label: t(locale, 'skills.title'), href: '/skills' }, { label: name.text ?? t(locale, 'skills.title') }]} />

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <DetailHeader
      title={name.text ?? t(locale, 'skills.title')}
      fallback={name.fallback}
      chips={[
        ...(skill.isUltimate ? [{ label: t(locale, 'skills.ultimate'), tone: 'ember' as const }] : []),
        { label: skillTypeLabel(locale, skill.type) },
        { label: `CD ${skill.cd ?? '—'}` }
      ]}
    />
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
              {heroName.text ?? t(locale, 'characters.title')}
            </a>
          {/each}
        </div>
      {:else}
        <EmptyState icon="users" title={t(locale, 'skills.noOwners')} />
      {/if}
    </div>

  </section>
</div>
