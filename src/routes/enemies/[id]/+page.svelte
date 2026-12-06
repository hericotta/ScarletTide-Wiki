<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber } from '#lib/format';
  import Provenance from '#lib/components/Provenance.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatChips from '#lib/components/StatChips.svelte';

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

<svelte:head><title>{name.text ?? `Monster #${enemy.id}`} · {t(locale, 'enemies.title')}</title></svelte:head>

<nav class="mb-3 flex items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/enemies" class="hover:text-ink-200">{t(locale, 'enemies.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="text-ink-300">{name.text ?? enemy.id}</span>
</nav>

<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
  <section class="panel p-5">
    <div class="flex flex-wrap items-center gap-2">
      <h1 class="text-2xl font-semibold text-ink-100">{name.text ?? `Monster #${enemy.id}`}</h1>
      {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
      <span class="chip chip-ember">Rating {enemy.rating ?? '—'}</span>
      <span class="chip">Career {enemy.career ?? '—'}</span>
      <span class="chip">ID {enemy.id}</span>
      {#if enemy.dataName}<span class="chip font-mono">{enemy.dataName}</span>{/if}
    </div>
    <p class="mt-3 text-[13px] leading-5 text-ink-300">
      {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
    </p>

    <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div class="stat"><p class="stat-label">HpRate</p><p class="stat-value">{formatNumber(enemy.hpRate)}</p></div>
      <div class="stat"><p class="stat-label">AtkRate</p><p class="stat-value">{formatNumber(enemy.atkRate)}</p></div>
      <div class="stat"><p class="stat-label">DefRate</p><p class="stat-value">{formatNumber(enemy.defRate)}</p></div>
      <div class="stat"><p class="stat-label">Unit ID</p><p class="stat-value">{enemy.unitId ?? '—'}</p></div>
    </div>

    <div class="mt-5">
      <h2 class="section-title mb-2">{t(locale, 'enemies.combat')}</h2>
      <p class="mb-2 text-[11px] leading-5 text-ink-500">{t(locale, 'enemies.combatDesc')}</p>
      {#if enemy.unit}
        <div class="rounded-lg border border-ink-700/70 bg-ink-950/40 p-3">
          <div class="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
            <span class="chip chip-jade">{t(locale, 'enemies.unit')} #{enemy.unit.id}</span>
            {#if enemy.unit.dataName}<span class="chip font-mono">{enemy.unit.dataName}</span>{/if}
            {#if enemy.unit.comment}<span class="text-[10px] text-ink-500">{enemy.unit.comment}</span>{/if}
          </div>
          <dl class="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.damageType')}</dt><dd class="stat-value text-base">{enemy.unit.damageType ?? '—'}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.occupation')}</dt><dd class="stat-value text-base">{enemy.unit.occupation ?? '—'}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.position')}</dt><dd class="stat-value text-base">{enemy.unit.position ?? '—'}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.rank')}</dt><dd class="stat-value text-base">{enemy.unit.rank ?? '—'}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.searchRadius')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.searchRadius)}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.moveSpeed')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.moveSpeed)}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.physResist')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.physResist)}</dd></div>
            <div class="stat"><dt class="stat-label">{t(locale, 'enemies.magicResist')}</dt><dd class="stat-value text-base">{formatNumber(enemy.unit.magicResist)}</dd></div>
          </dl>
        </div>
      {:else}
        <EmptyState icon="skull" title={t(locale, 'enemies.noUnit')} />
      {/if}

      <div class="mt-3 flex flex-wrap gap-1.5 text-[10px]">
        <span class="chip chip-ember">{t(locale, 'enemies.strongElement')}: {enemy.strongElement ?? '—'}</span>
        <span class="chip chip-missing">{t(locale, 'enemies.weakElement')}: {enemy.weakElement ?? '—'}</span>
        <span class="chip">{t(locale, 'enemies.growth')}: curve {enemy.growthCurve ?? '—'}</span>
      </div>

      {#if enemy.combatSkills.length}
        <div class="table-wrap mt-2">
          <table class="data-table">
            <thead><tr><th>ID</th><th>DataName</th><th>CD</th><th>InitCD</th><th>{t(locale, 'common.status')}</th></tr></thead>
            <tbody>
              {#each enemy.combatSkills as skill}
                <tr>
                  <td class="font-mono text-[11px] text-ink-500">{skill.id}</td>
                  <td class="font-mono text-[10px] text-ink-300">{skill.dataName ?? '—'}</td>
                  <td>{skill.cd ?? '—'}</td>
                  <td>{skill.initCd ?? '—'}</td>
                  <td>
                    {#if skill.resolved}
                      <a href={skill.path} class="chip chip-jade hover:border-jade-400">Skill #{skill.id}</a>
                    {:else}
                      <span class="chip chip-missing">{t(locale, 'enemies.unresolvedSkill')} #{skill.id}</span>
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
            <thead><tr><th>ID</th><th>{t(locale, 'common.name')}</th><th>{t(locale, 'common.description')}</th><th>Icon</th></tr></thead>
            <tbody>
              {#each enemy.skills as skill}
                {@const skillName = display(skill.name, locale)}
                {@const skillDesc = display(skill.description, locale)}
                <tr>
                  <td class="font-mono text-[11px] text-ink-500">{skill.id}</td>
                  <td>{skillName.text ?? '—'}{#if skillName.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}</td>
                  <td class="max-w-[520px] text-[11px] text-ink-400">{skillDesc.text ?? '—'}</td>
                  <td class="font-mono text-[10px] text-ink-500">{skill.icon ?? '—'}</td>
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
              <thead><tr><th>ID</th><th>{t(locale, 'drops.pools')}</th><th>Comment</th></tr></thead>
              <tbody>
                {#each enemy.drops as drop}
                  <tr>
                    <td><a href={drop.path} class="link">#{drop.id}</a></td>
                    <td>{drop.pools}</td>
                    <td class="text-[11px] text-ink-400">{drop.comment ?? '—'}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          <p class="mt-1 text-[10px] text-ink-500">Derived from Stage.DropID for stages whose MonsterPreview references this monster ID.</p>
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
          <RangeControl id="enemy-growth" label={t(locale, 'common.level')} min={enemy.growthRange?.min ?? 1} max={enemy.growthRange?.max ?? maxGrowth} bind:value={growthLevel} hint={`Curve ${enemy.growthCurve}`} />
          <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
            <StatChips value={selectedGrowth} columns={3} />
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
          <div class="stat"><p class="stat-label">Max Lv</p><p class="stat-value">{maxLevel.Level}</p></div>
          <div class="stat"><p class="stat-label">AttrHp</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeHp)}</p></div>
          <div class="stat"><p class="stat-label">AttrAtt</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeAtt)}</p></div>
          <div class="stat"><p class="stat-label">AttrDef</p><p class="stat-value">{formatNumber(maxLevel.AttrTypeDef)}</p></div>
        </div>
        <details class="rounded-lg border border-ink-700/70 bg-ink-950/40">
          <summary class="px-3 py-2 text-[11px] text-ink-300">{enemy.levels.length} levels</summary>
          <div class="max-h-[22rem] overflow-auto border-t border-ink-800/80">
            <table class="data-table">
              <thead><tr><th>Lv</th><th>ID</th><th>AttrHp</th><th>Att</th><th>Def</th><th>DropCoin</th><th>DropGoods1</th></tr></thead>
              <tbody>
                {#each enemy.levels as level}
                  <tr>
                    <td>{level.Level}</td><td class="font-mono text-[10px] text-ink-500">{level.ID}</td>
                    <td>{formatNumber(level.AttrTypeHp)}</td><td>{formatNumber(level.AttrTypeAtt)}</td><td>{formatNumber(level.AttrTypeDef)}</td>
                    <td>{formatNumber(level.DropCoin)}</td><td>{formatNumber(level.DropGoods1)}</td>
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

    <div class="mt-5">
      <JsonBlock value={enemy.raw} {locale} label={`Monster #${enemy.id} · raw JSON`} />
    </div>
  </section>

  <aside class="space-y-3">
    <Provenance entity={enemy} {locale} />
    {#if enemy.icon}
      <section class="panel-flat p-3">
        <h3 class="mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-500">Icon reference</h3>
        <p class="break-all font-mono text-[10px] text-ink-300">{enemy.icon}</p>
        <p class="mt-1 text-[10px] text-ink-500">No verified asset file. Placeholder only.</p>
      </section>
    {/if}
  </aside>
</div>
