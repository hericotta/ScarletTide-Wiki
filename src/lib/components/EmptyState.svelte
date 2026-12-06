<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    icon = 'database',
    title = '',
    message = ''
  }: { icon?: string; title?: string; message?: string } = $props();
</script>

<div class="empty-state flex flex-col items-center gap-2">
  <span class="grid h-10 w-10 place-items-center rounded-full border border-ink-600 bg-ink-800/70 text-ink-400">
    <Icon name={icon} size={18} />
  </span>
  {#if title}<p class="text-sm font-medium text-ink-200">{title}</p>{/if}
  {#if message}<p class="max-w-lg text-[12px] text-ink-500">{message}</p>{/if}
</div>
