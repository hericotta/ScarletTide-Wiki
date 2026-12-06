<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data, form }: { data: any; form: any } = $props();
  let locale: Locale = $derived(data.locale);
</script>

<svelte:head><title>{t(locale, 'admin.loginTitle')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'nav.admin')}
  title={t(locale, 'admin.loginTitle')}
  description={t(locale, 'admin.loginDesc')}
/>

<div class="mx-auto max-w-md">
  {#if !data.configured}
    <section class="panel p-4">
      <div class="flex items-start gap-2 rounded border border-gold-500/30 bg-gold-500/5 p-2.5 text-[12px] leading-5 text-gold-200">
        <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
        <span>{t(locale, 'admin.loginNotConfigured')}</span>
      </div>
      <h2 class="mt-4 text-sm font-medium text-ink-100">{t(locale, 'admin.authSetup')}</h2>
      <p class="mt-1 text-[12px] leading-5 text-ink-400">{t(locale, 'admin.authSetupDesc')}</p>
      <a href="/admin" class="btn btn-ghost mt-4"><Icon name="arrow-left" size={14} /> {t(locale, 'admin.backToAdmin')}</a>
    </section>
  {:else}
    <section class="panel p-4">
      <form method="POST" action="?/login" class="space-y-3">
        <input type="hidden" name="redirect" value={data.redirectTo} />
        <label class="block">
          <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'admin.password')}</span>
          <input
            class="input"
            type="password"
            name="password"
            autocomplete="current-password"
            required
          />
        </label>
        <button class="btn btn-primary w-full" type="submit"><Icon name="lock" size={14} /> {t(locale, 'admin.signIn')}</button>
      </form>

      {#if form?.error}
        <div class="mt-3 rounded border border-ember-500/40 bg-ember-500/10 p-2 text-[11px] text-ember-300">
          {#if form.error === 'empty'}{t(locale, 'admin.loginEmpty')}
          {:else if form.error === 'invalid-credentials'}{t(locale, 'admin.invalidCredentials')}
          {:else if form.error === 'rate-limited'}{t(locale, 'admin.rateLimited')}
          {:else if form.error === 'not-configured'}{t(locale, 'admin.loginNotConfigured')}
          {:else}{form.error}{/if}
        </div>
      {/if}

      <p class="mt-3 text-[10px] leading-5 text-ink-500">{t(locale, 'admin.sessionNote')}</p>
    </section>
  {/if}
</div>
