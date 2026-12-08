<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Locale } from '#lib/i18n';
  import { resolveAssetUrl } from '#lib/assets';
  import Icon from './Icon.svelte';
  import EntityPlaceholder from './EntityPlaceholder.svelte';

  let {
    assets,
    kind = 'hero',
    title = '',
    locale,
    className = '',
    fit = 'cover',
    showBadge = true,
    loading = 'lazy'
  }: {
    assets?: {
      animatedSrc?: string | null;
      staticSrc?: string | null;
      subAnimatedSrc?: string | null;
      subStaticSrc?: string | null;
    } | null;
    kind?: 'hero' | 'tidemark';
    title?: string;
    locale: Locale;
    className?: string;
    fit?: 'contain' | 'cover';
    showBadge?: boolean;
    loading?: 'lazy' | 'eager';
  } = $props();

  let animatedSrc = $derived(kind === 'tidemark' ? assets?.subAnimatedSrc : assets?.animatedSrc);
  let stillSrc = $derived(kind === 'tidemark' ? assets?.subStaticSrc : assets?.staticSrc);
  let broken = $state<Record<string, boolean>>({});
  let remoteFailed = $state<Record<string, boolean>>({});
  let reduceMotion = $state(false);

  onMount(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    reduceMotion = query.matches;
    const onChange = () => (reduceMotion = query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  });

  let liveSrc = $derived(
    animatedSrc && !reduceMotion && !broken[animatedSrc]
      ? animatedSrc
      : stillSrc && !broken[stillSrc]
        ? stillSrc
        : animatedSrc && !broken[animatedSrc]
          ? animatedSrc
          : null
  );
  let isAnimated = $derived(Boolean(liveSrc && liveSrc === animatedSrc));
  let resolution = $derived(
    liveSrc
      ? resolveAssetUrl({
          category: kind === 'tidemark' ? 'tidemark/splash' : 'characters/splash',
          filename: liveSrc.split('/').at(-1) ?? null,
          localUrl: liveSrc
        })
      : null
  );
  let imageSrc = $derived(
    liveSrc && resolution
      ? resolution.source === 'r2' && remoteFailed[liveSrc]
        ? liveSrc
        : resolution.url
      : null
  );
  let modeLabel = $derived(
    liveSrc
      ? isAnimated
        ? t(locale, 'assets.animated')
        : t(locale, 'assets.still')
      : t(locale, 'assets.missing')
  );

  function markBroken(src?: string | null) {
    if (!src) return;
    broken = { ...broken, [src]: true };
  }

  function handleImageError() {
    if (!liveSrc) return;
    if (resolution?.source === 'r2' && !remoteFailed[liveSrc]) {
      remoteFailed = { ...remoteFailed, [liveSrc]: true };
      return;
    }
    markBroken(liveSrc);
  }
</script>

<figure class="relative overflow-hidden rounded-xl border border-ink-700/70 bg-ink-950/60 shadow-inner {className}">
  {#if liveSrc}
    <img
      src={imageSrc}
      alt={title}
      {loading}
      fetchpriority={loading === 'eager' ? 'high' : undefined}
      decoding="async"
      draggable="false"
      class="h-full w-full {fit === 'contain' ? 'object-contain object-center' : 'object-cover object-top'}"
      onerror={handleImageError}
    />
  {:else}
    <div class="flex h-full w-full items-center justify-center bg-gradient-to-br from-ember-500/15 via-ink-900 to-ink-950 p-3">
      <EntityPlaceholder
        category={kind === 'tidemark' ? 'tidemark' : 'character'}
        label={title}
        className="max-h-full max-w-full border-0"
      />
    </div>
  {/if}
  {#if showBadge}
    <span
      class="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] leading-3 {liveSrc
        ? isAnimated
          ? 'border-ember-500/50 bg-ink-950/80 text-ember-300'
          : 'border-jade-500/40 bg-ink-950/80 text-jade-400'
        : 'border-dashed border-ink-500 bg-ink-950/80 text-ink-400'}"
    >
      <Icon name={liveSrc ? (isAnimated ? 'sparkles' : 'image') : 'image'} size={10} />
      {modeLabel}
    </span>
  {/if}
</figure>
