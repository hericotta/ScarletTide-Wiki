<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Locale } from '#lib/i18n';
  import { display, displayName, formatBirthday, formatNumber, rarityLabel } from '#lib/format';
  import { breakBonusStats } from '#lib/ascension';
  import EmptyState from '#lib/components/EmptyState.svelte';
  import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import SplashArt from '#lib/components/SplashArt.svelte';
  import RangeControl from '#lib/components/RangeControl.svelte';
  import StatList from '#lib/components/StatList.svelte';
  import SectionTabs from '#lib/components/SectionTabs.svelte';
  import SkillPanel from '#lib/components/SkillPanel.svelte';
  import TalentPanel from '#lib/components/TalentPanel.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let character = $derived(data.character);
  let name = $derived(displayName(character, locale));
  let description = $derived(display(character.description, locale));
  let story = $derived(display(character.story, locale));
  let baseinfo = $derived(display(character.baseinfo, locale));
  // CV: pinyin for Chinese names (from the original Chinese), Latin names kept.
  let cvText = $derived(
    character.cvPinyin ?? character.cv?.zh ?? display(character.cv, locale).text ?? '—'
  );

  const TAB_IDS = ['skills', 'progression', 'tidemarks'];
  let tabsReady = $state(false);
  let activeTab = $state('skills');

  onMount(() => {
    tabsReady = true;
    const hash = window.location.hash.slice(1);
    if (TAB_IDS.includes(hash)) activeTab = hash;
  });

  $effect(() => {
    if (!tabsReady) return;
    const hash = `#${activeTab}`;
    if (window.location.hash !== hash) history.replaceState(null, '', hash);
  });

  let maxLevel = $derived(Math.max(1, character.levels.length));
  let level = $state(1);
  let selectedLevel = $derived(character.levels.find((row: any) => row.Level === level) ?? character.levels[0] ?? null);
  // Base stats at the selected level + ascension bonuses of the active break
  // milestone only (no interpolation, no locked-milestone stats).
  let levelStats = $derived([
    { label: 'HP', value: formatNumber(selectedLevel?.AttrTypeHp, locale) },
    { label: 'ATK', value: formatNumber(selectedLevel?.AttrTypeAtt, locale) },
    { label: 'DEF', value: formatNumber(selectedLevel?.AttrTypeDef, locale) },
    ...breakBonusStats(character.breaks, level, locale).map((stat) => ({ ...stat, tone: 'accent' as const }))
  ]);

  let progressionRows = $derived([
    ...character.levels.map((row: any) => ({
      type: t(locale, 'characters.levelTable'),
      key: row.Level,
      hp: row.AttrTypeHp,
      atk: row.AttrTypeAtt,
      def: row.AttrTypeDef,
      cap: null
    })),
    ...character.breaks.map((row: any) => ({
      type: t(locale, 'characters.breakSection'),
      key: row.BreakLevel,
      hp: row.AttrTypeHp,
      atk: row.AttrTypeAtt,
      def: row.AttrTypeDef,
      cap: row.HeroLevelUpLimit
    }))
  ]);

  let resonanceLevel = $state(1);
  let selectedResonance = $derived(
    character.skillGroups.resonance.find((row: any) => row.level === resonanceLevel) ?? character.skillGroups.resonance[0] ?? null
  );
</script>

<svelte:head><title>{name.text ?? t(locale, 'characters.title')} · {t(locale, 'characters.title')}</title></svelte:head>

<Breadcrumbs
  {locale}
  items={[
    { label: t(locale, 'characters.title'), href: '/characters' },
    { label: name.text ?? t(locale, 'characters.title') }
  ]}
/>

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
      allowModeToggle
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
      <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-3">
        <div><dt class="text-ink-500">{t(locale, 'characters.birthday')}</dt><dd class="mt-0.5 text-ink-200">{formatBirthday(character.raw?.Birthday ?? character.birthday, locale)}</dd></div>
        <div><dt class="text-ink-500">{t(locale, 'characters.cv')}</dt><dd class="mt-0.5 text-ink-200">{cvText}</dd></div>
        <div><dt class="text-ink-500">{t(locale, 'characters.power')}</dt><dd class="mt-0.5 text-ink-200">{character.power ?? '—'}</dd></div>
      </dl>

      <div class="mt-4 space-y-2">
        {#if story.text}
          <details class="group panel-flat p-3">
            <summary class="flex list-none items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-ink-300 [&::-webkit-details-marker]:hidden">
              <span>{t(locale, 'characters.storySection')}</span>
              <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
            </summary>
            <div class="prose-data mt-2 max-h-[30rem] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-[12px] leading-5 text-ink-300">{story.text}</div>
          </details>
        {/if}

        {#if baseinfo.text}
          <details class="group panel-flat p-3">
            <summary class="flex list-none items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-ink-300 [&::-webkit-details-marker]:hidden">
              <span>{t(locale, 'characters.profile')}</span>
              <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
            </summary>
            <div class="mt-2 max-h-[24rem] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-[11px] leading-5 text-ink-400">{baseinfo.text}</div>
          </details>
        {/if}

        {#if character.topics.length}
          <details class="group panel-flat p-3">
            <summary class="flex list-none items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-ink-300 [&::-webkit-details-marker]:hidden">
              <span>{t(locale, 'characters.crewTopics')}</span>
              <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
            </summary>
            <ul class="mt-2 space-y-1.5">
              {#each character.topics as topic}
                {@const topicName = display(topic.title, locale)}
                <li><a href={`/story/crew-topic-${topic.id}`} class="link text-[12px]">{topicName.text ?? t(locale, 'story.kind.crew-topic')}</a></li>
              {/each}
            </ul>
          </details>
        {/if}

        {#if character.voices.length}
          <details class="group panel-flat p-3">
            <summary class="flex list-none items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-ink-300 [&::-webkit-details-marker]:hidden">
              <span>{t(locale, 'characters.voicesProfile')} · {character.voices.length}</span>
              <Icon name="chevron-down" size={14} className="shrink-0 transition group-open:rotate-180" />
            </summary>
            <p class="mb-2 mt-2 text-[10px] leading-4 text-ink-600">{t(locale, 'characters.skillVoiceNote')}</p>
            <div class="max-h-80 space-y-1 overflow-y-auto overscroll-contain">
              {#each character.voices as voice}
                {@const voiceName = display(voice.name, locale)}
                {@const voiceDes = display(voice.description, locale)}
                <div class="border-b border-ink-800/60 py-1 text-[10px]">
                  <span class="block break-words text-ink-300">{voiceName.text ?? t(locale, 'characters.voicesProfile')}</span>
                  {#if voiceDes.text}<p class="mt-0.5 whitespace-pre-wrap break-words text-ink-500">{voiceDes.text}</p>{/if}
                </div>
              {/each}
            </div>
          </details>
        {/if}
      </div>
    </div>
  </div>

  <div class="p-3 sm:p-4">
    {#if tabsReady}
      <SectionTabs
        label={t(locale, 'characters.title')}
        bind:active={activeTab}
        items={[
          { id: 'skills', label: t(locale, 'characters.skills') },
          { id: 'progression', label: t(locale, 'characters.levelTable') },
          { id: 'tidemarks', label: t(locale, 'characters.tidemarkSection') }
        ]}
      />
    {/if}

    <div
      id="panel-skills"
      role={tabsReady ? 'tabpanel' : undefined}
      aria-labelledby={tabsReady ? 'tab-skills' : undefined}
      hidden={tabsReady && activeTab !== 'skills'}
      class="space-y-5"
    >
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
          <span class="chip">{character.talents.filter((talent: any) => talent.NodeType === 3 || talent.NodeType === 2).length}</span>
        </div>
        {#if character.talents.length}
          <div class="space-y-2">
            {#each [{ type: 3, label: 'characters.talentMajor', open: true }, { type: 2, label: 'characters.talentMinor', open: false }] as group}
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
    </div>

    <div
      id="panel-progression"
      role={tabsReady ? 'tabpanel' : undefined}
      aria-labelledby={tabsReady ? 'tab-progression' : undefined}
      hidden={tabsReady && activeTab !== 'progression'}
      class="space-y-4"
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="section-title">{t(locale, 'characters.levelTable')} / {t(locale, 'characters.breakSection')}</h2>
        <span class="chip">{progressionRows.length}</span>
      </div>
      {#if character.levels.length}
        <div class="grid gap-2 sm:grid-cols-[240px_minmax(0,1fr)]">
          <RangeControl id="hero-level" label={t(locale, 'characters.levelPicker')} min={1} max={maxLevel} bind:value={level} />
          <StatList items={levelStats} />
        </div>
        {#if progressionRows.length}
          <details class="rounded-lg border border-ink-700/70 bg-ink-950/40">
            <summary class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[11px] text-ink-300" aria-label={t(locale, 'characters.levelTableToggle')} title={t(locale, 'characters.levelTableToggle')}>
              <Icon name="table" size={13} />
              <span>{t(locale, 'characters.levelTableToggle')}</span>
            </summary>
            <div class="max-h-[28rem] overflow-auto border-t border-ink-800/80">
              <table class="data-table">
                <thead><tr><th>{t(locale, 'common.type')}</th><th>{t(locale, 'common.level')}</th><th>HP</th><th>ATK</th><th>DEF</th><th>Cap</th></tr></thead>
                <tbody>
                  {#each progressionRows as row}
                    <tr class={row.type === t(locale, 'characters.levelTable') && row.key === level ? 'bg-gold-500/10' : ''}>
                      <td class="whitespace-nowrap text-[10px] text-ink-400">{row.type}</td>
                      <td>{row.key}</td>
                      <td>{formatNumber(row.hp, locale)}</td>
                      <td>{formatNumber(row.atk, locale)}</td>
                      <td>{formatNumber(row.def, locale)}</td>
                      <td>{row.cap ?? '—'}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          </details>
        {/if}
      {:else}
        <EmptyState icon="activity" title={t(locale, 'characters.noLevels')} />
      {/if}
    </div>

    <div
      id="panel-tidemarks"
      role={tabsReady ? 'tabpanel' : undefined}
      aria-labelledby={tabsReady ? 'tab-tidemarks' : undefined}
      hidden={tabsReady && activeTab !== 'tidemarks'}
    >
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
                <p class="break-words text-[13px] text-ink-100">{cardName.text ?? t(locale, 'tidemarks.title')} <span class="text-[10px] text-gold-300">{rarityLabel(card.rareLevel)}</span></p>
              </div>
              <Icon name="arrow-right" size={13} className="ml-auto text-ink-600" />
            </a>
          {/each}
        </div>
      {:else}
        <EmptyState icon="layers" />
      {/if}
    </div>
  </div>
</section>
