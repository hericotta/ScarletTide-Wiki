<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    label,
    value,
    hint = '',
    icon = 'activity',
    tone = 'default'
  }: {
    label: string;
    value: string | number;
    hint?: string;
    icon?: string;
    tone?: 'default' | 'ember' | 'gold' | 'jade';
  } = $props();

  const tones = {
    default: 'border-ink-700/70 bg-ink-850/70 text-ink-300',
    ember: 'border-ember-500/30 bg-ember-500/5 text-ember-300',
    gold: 'border-gold-500/30 bg-gold-500/5 text-gold-300',
    jade: 'border-jade-500/30 bg-jade-500/5 text-jade-400'
  };
</script>

<div class="rounded-lg border p-3 {tones[tone]}">
  <div class="flex items-center justify-between gap-2">
    <span class="text-[10px] font-semibold uppercase tracking-wider opacity-80">{label}</span>
    <Icon name={icon} size={14} />
  </div>
  <p class="mt-1.5 text-xl font-semibold tabular-nums text-ink-100">{value}</p>
  {#if hint}<p class="mt-0.5 text-[10px] text-ink-500">{hint}</p>{/if}
</div>
