<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatNumber, rarityLabel } from '#lib/format';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import SplashArt from '#lib/components/SplashArt.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatChips from '#lib/components/StatChips.svelte';
  import SkillPanel from '#lib/components/SkillPanel.svelte';
  import TalentPanel from '#lib/components/TalentPanel.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let character = $derived(data.character);
  let name = $derived(displayName(character, locale));
  let description = $derived(display(character.description, locale));
  let story = $derived(display(character.story, locale));
  let baseinfo = $derived(display(character.baseinfo, locale));
  let cv = $derived(display(character.cv, locale));

  let maxLevel = $derived(Math.max(1, character.levels.length));
  let level = $state(1);
  let selectedLevel = $derived(character.levels.find((row: any) => row.Level === level) ?? character.levels[0] ?? null);

  let resonanceLevel = $state(1);
  let selectedResonance = $derived(
    character.skillGroups.resonance.find((row: any) => row.level === resonanceLevel) ?? character.skillGroups.resonance[0] ?? null
  );
</script>

<svelte:head><title>{name.text ?? t(locale, 'characters.title')} · {t(locale, 'characters.title')}</title></svelte:head>

<nav class="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
  <a href="/characters" class="hover:text-ink-200">{t(locale, 'characters.title')}</a>
  <Icon name="chevron-right" size={11} />
  <span class="min-w-0 truncate text-ink-300">{name.text ?? t(locale, 'characters.title')}</span>
</nav>

<section class="panel overflow-hidden">
  <div class="border-b border-ink-700/60 bg-gradient-to-br from-ember-500/10 via-ink-900 to-ink-900 p-3 sm:p-5">
    <SplashArt
      assets={character.assets}
      kind="hero"
      title={name.text ?? ''}
      {locale}
      className="aspect-[4/3] w-full sm:aspect-[16/9] lg:aspect-[21/9]"
      fit="contain"
      showBadge={false}
      loading="eager"
    />

    <div class="mt-4 min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="min-w-0 text-2xl font-semibold text-ink-100 sm:text-3xl">{name.text ?? t(locale, 'characters.title')}</h1>
        {#if name.fallback}<span class="chip chip-missing">ZH</span>{/if}
        <span class="chip chip-ember">{rarityLabel(character.rareLevel)}</span>
      </div>
      <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">
        {#if description.text}{description.text}{#if description.fallback}<span class="ml-1 text-[9px] text-ink-500">ZH</span>{/if}{:else}<span class="text-ink-500">{t(locale, 'common.noData')}</span>{/if}
      </p>
      <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-4">
        <div><dt class="text-ink-500">{t(locale, 'characters.birthday')}</dt><dd class="mt-0.5 text-ink-200">{character.birthday ?? '—'}</dd></div>
        <div><dt class="text-ink-500">{t(locale, 'characters.cv')}</dt><dd class="mt-0.5 text-ink-200">{cv.text ?? '—'}</dd></div>
        <div><dt class="text-ink-500">{t(locale, 'characters.power')}</dt><dd class="mt-0.5 text-ink-200">{character.power ?? '—'}</dd></div>
        <div><dt class="text-ink-500">{t(locale, 'characters.subcards')}</dt><dd class="mt-0.5 text-ink-200">{character.subcards.length}</dd></div>
      </dl>
    </div>
  </div>

  <div class="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_320px]">
    <div class="space-y-5">
      <section>
        <div class="mb-2 flex items-center justify-between gap-2">
          <h2 class="section-title">{t(locale, 'characters.skills')}</h2>
          <span class="chip">{character.skills.length}</span>
        </div>
        <div class="space-y-2">
          {#if character.skillGroups.normal}
            <SkillPanel skill={character.skillGroups.normal} {locale} title={t(locale, 'characters.normalAttack')} tone="chip" />
          {/if}
          {#if character.skillGroups.skill}
            <SkillPanel skill={character.skillGroups.skill} {locale} title={t(locale, 'characters.skill')} tone="chip-jade" />
          {/if}
          {#if character.skillGroups.ultimate}
            <SkillPanel skill={character.skillGroups.ultimate} {locale} title={t(locale, 'characters.ultimate')} tone="chip-ember" />
          {/if}
        </div>
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'characters.resonance')}</h2>
        <p class="mb-2 text-[11px] leading-5 text-ink-500">{t(locale, 'characters.resonanceDesc')}</p>
        {#if character.skillGroups.resonance.length}
          <RangeControl
            id="resonance-level"
            label={t(locale, 'characters.resonance')}
            min={1}
            max={character.skillGroups.resonance.length}
            bind:value={resonanceLevel}
          />
          {#if selectedResonance?.skillId}
            <div class="mt-2">
              <SkillPanel
                skill={{
                  ...selectedResonance,
                  skillId: selectedResonance.skillId,
                  skillPath: selectedResonance.path,
                  name: selectedResonance.name,
                  description: selectedResonance.description,
                  scaling: selectedResonance.scaling,
                  category: `resonance-${selectedResonance.level}`
                }}
                {locale}
                title={`${t(locale, 'characters.resonance')} ${selectedResonance.level}`}
                tone="chip-gold"
              />
            </div>
          {/if}
        {:else}
          <EmptyState icon="sparkles" />
        {/if}
      </section>

      <section>
        <div class="mb-2 flex items-center justify-between gap-2">
          <h2 class="section-title">{t(locale, 'characters.talents')}</h2>
          <span class="chip">{character.talents.length}</span>
        </div>
        {#if character.talents.length}
          <div class="space-y-2">
            {#each [{ type: 1, label: 'characters.talentCore', open: true }, { type: 3, label: 'characters.talentMajor', open: true }, { type: 2, label: 'characters.talentMinor', open: false }] as group}
              {@const groupTalents = character.talents.filter((talent: any) => talent.NodeType === group.type)}
              {#if groupTalents.length}
                <details class="rounded-lg border border-ink-700/70 bg-ink-950/40" open={group.open}>
                  <summary class="flex items-center gap-2 px-3 py-2 text-[11px] text-ink-300">
                    <span class="font-medium">{t(locale, group.label as any)}</span>
                    <span class="chip text-[9px]">{groupTalents.length}</span>
                  </summary>
                  <div class="space-y-2 border-t border-ink-800/80 p-2">
                    {#each groupTalents as talent}
                      <TalentPanel {talent} {locale} />
                    {/each}
                  </div>
                </details>
              {/if}
            {/each}
          </div>
        {:else}
          <EmptyState icon="sparkles" />
        {/if}
      </section>

      <section>
        <div class="mb-2 flex items-center gap-2">
          <h2 class="section-title">{t(locale, 'characters.levelTable')}</h2>
          {#if character.levels.length}
            <details class="min-w-0 flex-1">
              <summary class="ml-auto flex w-fit cursor-pointer list-none items-center justify-center rounded border border-ink-700 p-1 text-ink-400 hover:text-ink-100" aria-label={t(locale, 'characters.levelTableToggle')} title={t(locale, 'characters.levelTableToggle')}>
                <Icon name="table" size={13} />
              </summary>
              <div class="mt-2 max-h-[24rem] overflow-auto rounded border border-ink-700">
                <table class="data-table">
                  <thead><tr><th>Lv</th><th>BaseHp</th><th>HP</th><th>ATK</th><th>DEF</th><th>ReqExp</th><th>ReqGold</th></tr></thead>
                  <tbody>
                    {#each character.levels as row}
                      <tr class={row.Level === level ? 'bg-gold-500/10' : ''}>
                        <td>{row.Level}</td>
                        <td>{formatNumber(row.BaseHp)}</td>
                        <td>{formatNumber(row.AttrTypeHp)}</td>
                        <td>{formatNumber(row.AttrTypeAtt)}</td>
                        <td>{formatNumber(row.AttrTypeDef)}</td>
                        <td>{formatNumber(row.RequireExp)}</td>
                        <td>{formatNumber(row.RequireGold)}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            </details>
          {/if}
        </div>
        {#if character.levels.length}
          <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
            <RangeControl id="hero-level" label={t(locale, 'characters.levelPicker')} min={1} max={maxLevel} bind:value={level} />
            <div class="rounded-lg border border-ink-700/70 bg-ink-900/50 p-2.5">
              <StatChips value={selectedLevel} columns={3} skip={['RequireExp', 'RequireGold', 'MaxSan', 'Maxhungury', 'Basehungury']} />
              <p class="mt-1.5 text-[10px] text-ink-500">
                EXP {formatNumber(selectedLevel?.RequireExp)} · Gold {formatNumber(selectedLevel?.RequireGold)}
              </p>
            </div>
          </div>
        {:else}
          <EmptyState icon="activity" title={t(locale, 'characters.noLevels')} />
        {/if}
      </section>

      <section>
        <h2 class="section-title mb-2">{t(locale, 'characters.breakSection')}</h2>
        {#if character.breaks.length}
          <details class="rounded-lg border border-ink-700/70 bg-ink-950/40">
            <summary class="px-3 py-2 text-[11px] text-ink-300">{character.breaks.length} · Lv {character.breakRange?.min}–{character.breakRange?.max}</summary>
            <div class="max-h-72 overflow-auto border-t border-ink-800/80">
              <table class="data-table">
                <thead><tr><th>Break</th><th>Lv limit</th><th>ATK</th><th>HP</th><th>DEF</th><th>Dialog</th></tr></thead>
                <tbody>
                  {#each character.breaks as row}
                    <tr>
                      <td>{row.BreakLevel}</td>
                      <td>{row.HeroLevelUpLimit ?? '—'}</td>
                      <td>{formatNumber(row.AttrTypeAtt)}</td>
                      <td>{formatNumber(row.AttrTypeHp)}</td>
                      <td>{formatNumber(row.AttrTypeDef)}</td>
                      <td class="max-w-[220px] truncate text-[10px] text-ink-500">{display(row.dialog, locale).text ?? '—'}</td>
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
        <h2 class="section-title mb-2">{t(locale, 'characters.tidemarkSection')}</h2>
        {#if character.subcards.length}
          <div class="grid gap-2 sm:grid-cols-2">
            {#each character.subcards as card}
              {@const cardName = display(card.name, locale)}
              <a href={card.path} class="panel-flat flex items-center gap-3 p-3 transition hover:border-gold-500/40">
                {#if card.thumbSrc}
                  <img src={card.thumbSrc} alt="" loading="lazy" class="h-11 w-11 shrink-0 rounded-md border border-ink-600 object-cover object-top" />
                {:else}
                  <span class="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-ink-600 bg-ink-800 text-gold-300"><Icon name="layers" size={15} /></span>
                {/if}
                <div class="min-w-0">
                  <p class="truncate text-[13px] text-ink-100">{cardName.text ?? t(locale, 'tidemarks.title')}</p>
                  <p class="text-[10px] text-ink-500">{card.rareLevel ?? '—'}★ · Lv {card.levelRange?.min ?? '—'}–{card.levelRange?.max ?? '—'}</p>
                </div>
                <Icon name="arrow-right" size={13} className="ml-auto text-ink-600" />
              </a>
            {/each}
          </div>
        {:else}
          <EmptyState icon="layers" />
        {/if}
      </section>
    </div>

    <aside class="space-y-3">
      {#if story.text}
        <details class="panel-flat p-3" open>
          <summary class="text-[11px] font-medium text-ink-300">{t(locale, 'characters.storySection')}</summary>
          <div class="prose-data mt-2 max-h-[30rem] overflow-auto whitespace-pre-wrap text-[12px] leading-5 text-ink-300">{story.text}</div>
        </details>
      {/if}

      {#if baseinfo.text}
        <section class="panel-flat p-3">
          <h3 class="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'characters.profile')}</h3>
          <p class="whitespace-pre-wrap text-[11px] leading-5 text-ink-400">{baseinfo.text}</p>
        </section>
      {/if}

      {#if character.topics.length}
        <section class="panel-flat p-3">
          <h3 class="mb-2 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'characters.crewTopics')}</h3>
          <ul class="space-y-1.5">
            {#each character.topics as topic}
              {@const topicName = display(topic.title, locale)}
              <li><a href={`/story/crew-topic-${topic.id}`} class="link text-[12px]">{topicName.text ?? t(locale, 'story.kind.crew-topic')}</a></li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if character.voices.length}
        <section class="panel-flat p-3">
          <h3 class="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">{t(locale, 'characters.voicesProfile')} · {character.voices.length}</h3>
          <p class="mb-2 text-[10px] leading-4 text-ink-600">{t(locale, 'characters.skillVoiceNote')}</p>
          <div class="max-h-80 space-y-1 overflow-auto">
            {#each character.voices as voice}
              {@const voiceName = display(voice.name, locale)}
              {@const voiceDes = display(voice.description, locale)}
              <div class="border-b border-ink-800/60 py-1 text-[10px]">
                <span class="block truncate text-ink-300">{voiceName.text ?? voice.Comment ?? t(locale, 'characters.voicesProfile')}</span>
                {#if voiceDes.text}<p class="mt-0.5 line-clamp-2 text-ink-500">{voiceDes.text}</p>{/if}
              </div>
            {/each}
          </div>
        </section>
      {/if}
    </aside>
  </div>
</section>
