<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber, rarityLabel } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let character = $derived(data.character);
  let name = $derived(displayName(character, locale));
  let description = $derived(display(character.description, locale));
  let story = $derived(display(character.story, locale));
  let baseinfo = $derived(display(character.baseinfo, locale));
  let cv = $derived(display(character.cv, locale));
  let maxLevel = $derived(character.levels.length ? character.levels[character.levels.length - 1] : null);
</script>

<svelte:head><title>{name.text ?? `Hero #${character.id}`} · {t(locale, 'characters.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/characters" class="hover:text-ink-200">{t(locale, 'characters.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? character.id}</span>
</nav>

<section class="panel overflow-hidden">
  <div class="relative border-b border-ink-700/60 bg-gradient-to-r from-ember-500/10 via-ink-900 to-ink-900 p-5">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div class="grid h-24 w-24 shrink-0 place-items-center rounded-xl border border-ember-500/30 bg-ink-950/60 text-4xl font-semibold text-ember-200 shadow-inner">
        {(name.text ?? '?').slice(0, 1)}
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `Hero #${character.id}`}</h1>
          {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
          <span class="chip chip-ember">{rarityLabel(character.rareLevel)}</span>
          <span class="chip">ID {character.id}</span>
          {#if character.dataName}<span class="chip font-mono">{character.dataName}</span>{/if}
        </div>
        <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">
          {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
        </p>
        <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] sm:grid-cols-4">
          <div><dt class="text-ink-500">{t(locale, 'characters.birthday')}</dt><dd class="text-ink-200">{character.birthday ?? '—'}</dd></div>
          <div><dt class="text-ink-500">{t(locale, 'characters.cv')}</dt><dd class="text-ink-200">{cv.text ?? '—'}</dd></div>
          <div><dt class="text-ink-500">{t(locale, 'characters.power')}</dt><dd class="text-ink-200">{character.power ?? '—'}</dd></div>
          <div><dt class="text-ink-500">{t(locale, 'characters.unit')}</dt><dd class="text-ink-200">{character.unitId ?? '—'}</dd></div>
        </dl>
      </div>
      <a href="/database/Hero" class="btn btn-ghost shrink-0 text-[11px]"><Icon name="table" size={13} /> Hero</a>
    </div>
  </div>

  <div class="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_300px]">
    <div class="space-y-4">
      <section>
        <div class="mb-2 flex items-center justify-between">
          <h2 class="section-title">{t(locale, 'characters.skills')}</h2>
          <span class="text-[10px] text-ink-500">{character.skills.length} unique</span>
        </div>
        {#if character.skillUnlocks.length}
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>★</th><th>{t(locale, 'common.name')}</th><th>DataName</th><th>ID</th><th></th></tr></thead>
              <tbody>
                {#each character.skillUnlocks as unlock}
                  {@const skillName = display(unlock.name, locale)}
                  <tr>
                    <td><span class="chip chip-gold">{unlock.star}★</span></td>
                    <td>{skillName.text ?? '—'}</td>
                    <td class="font-mono text-[11px] text-ink-400">{unlock.dataName}</td>
                    <td class="font-mono text-[11px] text-ink-500">{unlock.skillId}</td>
                    <td><a href={unlock.skillPath} class="link text-[11px]">{t(locale, 'common.details')} →</a></td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <EmptyState icon="sparkles" title={t(locale, 'characters.noSkills')} />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'characters.levelTable')}</h2>
        {#if maxLevel}
          <div class="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div class="stat"><p class="stat-label">{t(locale, 'common.level')}</p><p class="stat-value">{maxLevel.Level}</p></div>
            <div class="stat"><p class="stat-label">BaseHp</p><p class="stat-value">{formatNumber(maxLevel.BaseHp)}</p></div>
            <div class="stat"><p class="stat-label">AttrTypeHp</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeHp)}</p></div>
            <div class="stat"><p class="stat-label">AttrTypeAtt</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeAtt)}</p></div>
          </div>
          <details class="rounded-lg border border-ink-700/70 bg-ink-950/40">
            <summary class="px-3 py-2 text-[11px] text-ink-300">{character.levels.length} levels · ID {maxLevel.ID}</summary>
            <div class="max-h-[24rem] overflow-auto border-t border-ink-800/80">
              <table class="data-table">
                <thead><tr><th>Lv</th><th>ID</th><th>BaseHp</th><th>AttrHp</th><th>Att</th><th>Def</th><th>ReqExp</th><th>ReqGold</th></tr></thead>
                <tbody>
                  {#each character.levels as level}
                    <tr>
                      <td>{level.Level}</td><td class="font-mono text-[10px] text-ink-500">{level.ID}</td>
                      <td>{formatNumber(level.BaseHp)}</td><td>{formatNumber(level.AttrTypeHp)}</td><td>{formatNumber(level.AttrTypeAtt)}</td>
                      <td>{formatNumber(level.AttrTypeDef)}</td><td>{formatNumber(level.RequireExp)}</td><td>{formatNumber(level.RequireGold)}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </details>
        {:else}
          <EmptyState icon="activity" />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'characters.relatedCards')}</h2>
        {#if character.subcards.length}
          <div class="grid gap-2 sm:grid-cols-2">
            {#each character.subcards as card}
              {@const cardName = display(card.name, locale)}
              <div class="panel-flat flex items-center gap-3 p-3">
                <span class="grid h-9 w-9 place-items-center rounded-md border border-ink-600 bg-ink-800 text-gold-300"><Icon name="layers" size={15} /></span>
                <div class="min-w-0">
                  <p class="truncate text-[13px] text-ink-100">{cardName.text ?? `SubCard #${card.id}`}</p>
                  <p class="text-[10px] text-ink-500">ID {card.id} · {card.rareLevel ?? '—'}★</p>
                </div>
                <a href="/database/SubCard" class="ml-auto text-[10px] text-gold-400 hover:text-gold-300">source</a>
              </div>
            {/each}
          </div>
        {:else}
          <EmptyState icon="layers" />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'common.rawData')}</h2>
        <JsonBlock value={character.raw} {locale} label={`Hero #${character.id} · raw JSON`} />
      </section>
    </div>

    <aside class="space-y-3">
      <Provenance entity={character} {locale} />

      {#if story.text}
        <details class="panel-flat p-3">
          <summary class="text-[11px] font-medium text-ink-300">{t(locale, 'common.overview')} · story</summary>
          <div class="prose-data mt-2 max-h-[30rem] overflow-auto whitespace-pre-wrap text-[12px] leading-5 text-ink-300">{story.text}</div>
        </details>
      {/if}

      {#if character.topics.length}
        <section class="panel-flat p-3">
          <h3 class="mb-2 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'characters.crewTopics')}</h3>
          <ul class="space-y-1.5">
            {#each character.topics as topic}
              {@const topicName = display(topic.title, locale)}
              <li><a href={`/story/crew-topic-${topic.id}`} class="link text-[12px]">{topicName.text ?? `Crew topic #${topic.id}`}</a></li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if character.voices.length}
        <section class="panel-flat p-3">
          <h3 class="mb-2 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'characters.voices')} · {character.voices.length}</h3>
          <div class="max-h-64 space-y-1 overflow-auto">
            {#each character.voices.slice(0, 20) as voice}
              <div class="flex items-center justify-between gap-2 border-b border-ink-800/60 py-1 text-[10px]">
                <span class="truncate text-ink-400">{voice.Comment ?? voice.FileName ?? `Voice #${voice.ID}`}</span>
                <span class="font-mono text-ink-600">{voice.ID}</span>
              </div>
            {/each}
          </div>
          <a href="/database/Voice" class="mt-2 block text-[10px] text-gold-400 hover:text-gold-300">{t(locale, 'common.viewRawTable')}</a>
        </section>
      {/if}

      {#if baseinfo.text}
        <section class="panel-flat p-3">
          <h3 class="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">Baseinfo</h3>
          <p class="whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{baseinfo.text}</p>
        </section>
      {/if}
    </aside>
  </div>
</section>
