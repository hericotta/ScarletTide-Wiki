<script lang="ts">
  type ChipTone = 'default' | 'ember' | 'gold' | 'jade' | 'missing';
  type Chip = { label: string; tone?: ChipTone; title?: string };

  let {
    title,
    fallback = false,
    kicker = '',
    chips = [],
    description = '',
    className = ''
  }: {
    title: string;
    fallback?: boolean;
    kicker?: string;
    chips?: Chip[];
    description?: string;
    className?: string;
  } = $props();

  function toneClass(tone: ChipTone = 'default'): string {
    if (tone === 'ember') return 'chip-ember';
    if (tone === 'gold') return 'chip-gold';
    if (tone === 'jade') return 'chip-jade';
    if (tone === 'missing') return 'chip-missing';
    return '';
  }
</script>

<header data-detail-header class="min-w-0 {className}">
  <div class="flex flex-wrap items-center gap-2">
    {#if kicker}<span class="chip chip-gold">{kicker}</span>{/if}
    <h1 class="text-2xl font-semibold text-ink-100">{title}</h1>
    {#if fallback}<span class="chip chip-missing">ZH</span>{/if}
    {#each chips as chip, index (index)}
      <span class="chip {toneClass(chip.tone)}" title={chip.title}>{chip.label}</span>
    {/each}
  </div>
  {#if description}
    <p class="mt-2 max-w-3xl text-[13px] leading-5 text-ink-300">{description}</p>
  {/if}
</header>
