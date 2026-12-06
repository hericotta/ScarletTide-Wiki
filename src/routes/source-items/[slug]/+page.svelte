<script lang="ts">
  import { display } from '#lib/format';
  import type { Locale } from '#lib/i18n';
  import ItemDetailView from '#lib/components/ItemDetailView.svelte';

  let { data }: { data: any } = $props();
  let locale: Locale = $derived(data.locale);
  let name = $derived(display(data.item.names, locale));
</script>

<svelte:head><title>{name.text ?? data.item.name} · {data.item.sourceTable}</title></svelte:head>
<ItemDetailView item={data.item} {locale} kind="source" linkedItems={data.linkedItems} />
