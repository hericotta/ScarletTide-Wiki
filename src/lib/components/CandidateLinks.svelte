<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import Icon from './Icon.svelte';

  let { candidates = [], locale }: { candidates?: any[]; locale: Locale } = $props();
</script>

{#if candidates.length}
  <div class="flex flex-wrap gap-1">
    {#each candidates as candidate}
      <a
        href={candidate.path}
        class="inline-flex items-center gap-1 rounded border border-ink-600 bg-ink-800/70 px-1.5 py-0.5 text-[10px] text-ink-300 hover:border-gold-500/40 hover:text-gold-300"
        title={candidate.kind === 'source-item' ? `${candidate.table}:${candidate.id}` : `${candidate.type}:${candidate.id}`}
      >
        <span class="text-ink-500">{candidate.kind === 'source-item' ? candidate.table : candidate.type}</span>
        <span>{candidate.name ?? `#${candidate.id}`}</span>
        <span class="font-mono text-ink-600">#{candidate.id}</span>
      </a>
    {/each}
  </div>
{:else}
  <span class="text-[11px] text-ink-600">{t(locale, 'common.noData')}</span>
{/if}
