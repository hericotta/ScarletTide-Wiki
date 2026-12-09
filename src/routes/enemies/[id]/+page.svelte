<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber } from '#lib/format';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import DetailBreadcrumb from '#lib/components/DetailBreadcrumb.svelte';
  import DetailHeader from '#lib/components/DetailHeader.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatChips from '#lib/components/StatChips.svelte';
  import { enemyCareerLabel, enemyElementLabel } from '#lib/enum-display';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let enemy = $derived(data.enemy);
  let name = $derived(displayName(enemy, locale));
  let description = $derived(display(enemy.description, locale));
  let maxLevel = $derived(enemy.levels.length ? enemy.levels[enemy.levels.length - 1] : null);
  let maxGrowth = $derived(Math.max(1, enemy.growth.length));
  let growthLevel = $state(1);
  let selectedGrowth = $derived(enemy.growth.find((row: any) => row.level === growthLevel) ?? enemy.growth[0] ?? null);
</script>

<svelte:head><title>{name.text ?? t(locale, 'enemies.title')} · {t(locale, 'enemies.title')}</title></svelte:head>

<DetailBreadcrumb items={[{ label: t(locale, 'enemies.title'), href: '/enemies' }, { label: name.text ?? t(locale, 'enemies.title') }]} />

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <DetailHeader
      title={name.text ?? t(locale, 'enemies.title')}
      fallback={name.fallback}
      chips={[
        { label: `${t(locale, 'enemies.rating')}: ${enemy.rating ?? '—'}`, tone: 'ember' },
        { label: `${t(locale, 'enemies.career')}: ${enemyCareerLabel(locale, enemy.career)}` }
      ]}
    />
    <p class="mt-3 text-[13px] leading-5 text-ink-300">
      {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
    </p>

    <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div class="stat"><p class="stat-label">{t(locale, 'attr.hp')}</p><p class="stat-value">{formatNumber(enemy.hpRate, locale)}</p></div>
      <div class="stat"><p class="stat-label">{t(locale, 'attr.atk')}</p><p class="stat-value">{formatNumber(enemy.atkRate, locale)}</p></div>
      <div class="stat"><p class="stat-label">{t(locale, 'attr.def')}</p><p class="stat-value">{formatNumber(enemy.defRate, locale)}</p></div>
    </div>

    <div class="mt-5">
      <h2 class="section-title mb-2">{t(locale, 'enemies.combat')}</h2>
      <p class="mb-2 text-[11px] leading-5 text-ink-500">{t(locale, 'enemies.combatDesc')}</p>
      {#if enemy.unit}
        <div class="rounded-lg border border-ink-700/70 bg-ink-950/40 p-3">
          <div class="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span class="chip chip-jade">{t(locale, 'enemies.unit')}</span>

          </div>
          <dl class="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.damageType')}</dt><dd class="stat-value text-base">{enemy.unit.damageType === null || enemy.unit.damageType === undefined ? '—' : t(locale, 'common.unverifiedValue')}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.occupation')}</dt><dd class="stat-value text-base">{enemy.unit.occupation === null || enemy.unit.occupation === undefined ? '—' : t(locale, 'common.unverifiedValue')}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.position')}</dt><dd class="stat-value text-base">{enemy.unit.position === null || enemy.unit.position === undefined ? '—' : t(locale, 'common.unverifiedValue')}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.rank')}</dt><dd class="stat-value text-base">{enemy.unit.rank ?? '—'}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.searchRadius')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.searchRadius, locale)}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.moveSpeed')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.moveSpeed, locale)}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.physResist')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.physResist, locale)}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.magicResist')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.magicResist, locale)}</dd></div>
          </dl>
        </div>
      {:else}
        <EmptyState icon="skull" title={t(locale, 'enemies.noUnit')} />
      {/if}

      <div class="mt-3 flex flex-wrap gap-1.5 text-[10px]">
        <span class="chip chip-ember">{t(locale, 'enemies.strongElement')}: {enemyElementLabel(locale, enemy.strongElement)}</span>
        <span class="chip chip-missing">{t(locale, 'enemies.weakElement')}: {enemyElementLabel(locale, enemy.weakElement)}</span>
        <span class="chip">{t(locale, 'enemies.growth')}: {t(locale, 'enemies.growthUnknown')}</span>
      </div>

      {#if enemy.combatSkills.length}
        <div class="table-wrap mt-2">
          <table class="data-table">
            <thead><tr><th>CD</th><th>{t(locale, 'enemies.initialCd')}</th><th>{t(locale, 'common.status')}</th></tr></thead>
            <tbody>
              {#each enemy.combatSkills as skill}
                <tr>
                  <td>{skill.cd ?? '—'}</td>
                  <td>{skill.initCd ?? '—'}</td>
                  <td>
                    {#if skill.resolved}
                      <a href={skill.path} class="chip chip-jade hover:border-jade-400">{t(locale, 'skills.title')}</a>
                    {:else}
                      <span class="chip chip-missing">{t(locale, 'enemies.unresolvedSkill')}</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>

    <div class="mt-5">
      <h2 class="section-title mb-2">{t(locale, 'enemies.skills')}</h2>
      {#if enemy.skills.length}
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>{t(locale, 'common.name')}</th><th>{t(locale, 'common.description')}</th></tr></thead>
            <tbody>
              {#each enemy.skills as skill}
                {@const skillName = display(skill.name, locale)}
                {@const skillDesc = display(skill.description, locale)}
                <tr>
                  <td>{skillName.text ?? '—'}{#if skillName.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</td>
                  <td class="max-w-[520px] text-[11px] text-ink-400">{skillDesc.text ?? '—'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <EmptyState icon="sparkles" />
      {/if}
    </div>

    <div class="mt-5 grid gap-4 xl:grid-cols-2">
      <div>
        <h2 class="section-title mb-2">{t(locale, 'enemies.stages')}</h2>
        {#if enemy.stages.length}
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>ID</th><th>Index</th><th>{t(locale, 'common.name')}</th><th>Drop</th></tr></thead>
              <tbody>
                {#each enemy.stages as stage}
                  {@const stageName = display(stage.name, locale)}
                  <tr>
                    <td class="font-mono text-[11px] text-ink-500">{stage.id}</td>
                    <td>{stage.stageIndex ?? '—'}</td>
                    <td><a href={stage.path} class="link">{stageName.text ?? `Stage #${stage.id}`}</a></td>
                    <td>{#if stage.dropId}<a href={`/drops/${stage.dropId}`} class="link text-[11px]">#{stage.dropId}</a>{:else}—{/if}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <EmptyState icon="map" title={t(locale, 'enemies.noStages')} message={enemy.notes[0]} />
        {/if}
      </div>

      <div>
        <h2 class="section-title mb-2">{t(locale, 'enemies.drops')}</h2>
        {#if enemy.drops.length}
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>{t(locale, 'drops.title')}</th><th>{t(locale, 'drops.pools')}</th></tr></thead>
              <tbody>
                {#each enemy.drops as drop}
                  <tr>
                    <td><a href={drop.path} class="link">{drop.comment ?? t(locale, 'drops.title')}</a></td>
                    <td>{drop.pools}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <EmptyState icon="gift" />
        {/if}
      </div>
    </div>

    <div class="mt-5">
      <h2 class="section-title mb-2">{t(locale, 'enemies.growth')}</h2>
      <p class="mb-2 text-[11px] text-ink-500">{t(locale, 'enemies.growthDesc')}</p>
      {#if enemy.growth.length}
        <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
          <RangeControl id="enemy-growth" label={t(locale, 'common.level')} min={enemy.growthRange?.min ?? 1} max={enemy.growthRange?.max ?? maxGrowth} bind:value={growthLevel} />
          <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
            <StatChips value={selectedGrowth} {locale} columns={3} />
          </div>
        </div>
      {:else}
        <EmptyState icon="activity" title={t(locale, 'enemies.noGrowth')} />
      {/if}
    </div>

    <div class="mt-5">
      <h2 class="section-title mb-2">{t(locale, 'enemies.levels')}</h2>
      {#if maxLevel}
        <div class="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="stat"><p class="stat-label">{t(locale, 'common.level')}</p><p class="stat-value">{maxLevel.Level}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'attr.hp')}</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeHp, locale)}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'attr.atk')}</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeAtt, locale)}</p></div>
          <div class="stat"><p class="stat-label">{t(locale, 'attr.def')}</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeDef, locale)}</p></div>
        </div>
        <details class="rounded-lg border border-ink-700/70 bg-ink-950/40">
          <summary class="px-3 py-2 text-[11px] text-ink-300">{enemy.levels.length} {t(locale, 'common.levels')}</summary>
          <div class="max-h-[22rem] overflow-auto border-t border-ink-800/80">
            <table class="data-table">
              <thead><tr><th>{t(locale, 'common.level')}</th><th>{t(locale, 'attr.hp')}</th><th>{t(locale, 'attr.atk')}</th><th>{t(locale, 'attr.def')}</th><th>{t(locale, 'enemies.dropCoin')}</th><th>{t(locale, 'enemies.dropGoods')}</th></tr></thead>
              <tbody>
                {#each enemy.levels as level}
                  <tr>
                    <td>{level.Level}</td>
                    <td>{formatNumber(level.AttrTypeHp, locale)}</td><td>{formatNumber(level.AttrTypeAtt, locale)}</td><td>{formatNumber(level.AttrTypeDef, locale)}</td>
                    <td>{formatNumber(level.DropCoin, locale)}</td><td>{formatNumber(level.DropGoods1, locale)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </details>
      {:else}
        <EmptyState icon="activity" />
      {/if}
    </div>

  </section>
</div>
