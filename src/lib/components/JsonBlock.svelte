<script lang="ts">
  import { prettyJson } from '#lib/format';
  import { t, type Locale } from '#lib/i18n';
  import Icon from './Icon.svelte';

  let {
    value,
    locale,
    label = '',
    open = false
  }: { value: unknown; locale: Locale; label?: string; open?: boolean } = $props();
  let copied = $state(false);
  let text = $derived(prettyJson(value));

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 1200);
    } catch {
      copied = false;
    }
  }
</script>

<details class="group rounded-lg border border-ink-700/70 bg-ink-950/60" open={open}>
  <summary class="flex items-center gap-2 px-3 py-2 text-[11px] font-medium text-ink-300">
    <Icon name="chevron-right" size={13} className="transition group-open:rotate-90" />
    <span>{label || t(locale, 'common.rawData')}</span>
    <span class="ml-auto font-mono text-[10px] text-ink-600">{text.length.toLocaleString()} {t(locale, 'common.chars')}</span>
  </summary>
  <div class="relative border-t border-ink-800/80">
    <button class="absolute right-2 top-2 z-10 rounded border border-ink-600 bg-ink-800 px-1.5 py-1 text-[10px] text-ink-300 hover:text-ink-100" onclick={copy}>
      {copied ? t(locale, 'common.copied') : t(locale, 'common.copy')}
    </button>
    <pre class="max-h-[28rem] overflow-auto p-3 pr-16 font-mono text-[11px] leading-5 text-ink-300">{text}</pre>
  </div>
</details>
