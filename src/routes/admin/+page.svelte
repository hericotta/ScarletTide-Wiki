<script lang="ts">
  import { t, type Locale } from '#lib/i18n';
  import { formatBytes, formatNumber } from '#lib/format';
  import PageHeader from '#lib/components/PageHeader.svelte';
  import JsonBlock from '#lib/components/JsonBlock.svelte';
  import Icon from '#lib/components/Icon.svelte';

  let { data, form }: { data: any; form: any } = $props();
  let locale: Locale = $derived(data.locale);
  let vi = $derived(data.meta.localization.vi);
  let sources = $derived(vi.sourceCounts ?? {});
  let enKeys = $derived(Object.values(vi.enSourceCounts ?? {}).reduce((sum: number, value: any) => sum + Number(value || 0), 0));

  const roadmap = [
    ['admin.auth', 'admin.implemented'],
    ['admin.jsonDryRun', 'admin.readOnly'],
    ['admin.zipAnalysis', 'admin.readOnly'],
    ['admin.duplicateCheck', 'admin.readOnly'],
    ['admin.crowdinPreview', 'admin.readOnly'],
    ['admin.importCommit', 'admin.notImplemented'],
    ['admin.zipImport', 'admin.notImplemented'],
    ['admin.crowdinApply', 'admin.notImplemented'],
    ['admin.translationManager', 'admin.notImplemented'],
    ['admin.changeLog', 'admin.notImplemented'],
    ['admin.rollback', 'admin.notImplemented'],
    ['admin.contentManager', 'admin.notImplemented']
  ] as const;

  function zipStatusKey(status: string) {
    switch (status) {
      case 'selected': return 'admin.zipSelected' as const;
      case 'directory': return 'admin.zipDirectory' as const;
      case 'ignored': return 'admin.zipIgnored' as const;
      case 'too-large': return 'admin.zipTooLargeEntry' as const;
      case 'unsafe': return 'admin.zipUnsafePath' as const;
      case 'duplicate': return 'admin.zipDuplicateEntry' as const;
      default: return 'admin.zipSkipped' as const;
    }
  }

  function zipStatusClass(status: string) {
    if (status === 'selected') return 'chip-jade';
    if (status === 'unsafe' || status === 'too-large' || status === 'duplicate') return 'chip-ember';
    return 'chip-missing';
  }
</script>

<svelte:head><title>{t(locale, 'admin.title')} · {t(locale, 'site.subtitle')}</title></svelte:head>

<PageHeader
  eyebrow={t(locale, 'nav.admin')}
  title={t(locale, 'admin.title')}
  description={t(locale, 'admin.desc')}
  count={data.meta.counts.tables}
  countLabel={t(locale, 'database.tables')}
>
  <span class="chip chip-missing">{t(locale, 'admin.readOnly')}</span>
  <span class="chip chip-gold">{t(locale, 'admin.dryRun')}</span>
  {#if data.adminConfigured}
    <span class="chip chip-jade">{data.admin ? t(locale, 'admin.signedIn') : t(locale, 'admin.signedOut')}</span>
    {#if data.admin}
      <form method="POST" action="?/logout">
        <button class="btn btn-ghost h-7 px-2 text-[11px]" type="submit"><Icon name="lock" size={12} /> {t(locale, 'admin.logout')}</button>
      </form>
    {/if}
  {:else}
    <span class="chip chip-missing">{t(locale, 'admin.notConfigured')}</span>
  {/if}
</PageHeader>

<div class="mb-4 rounded-lg border border-ember-500/35 bg-ember-500/5 p-3 text-[12px] leading-5 text-ember-200">
  <div class="flex items-start gap-2">
    <Icon name="lock" size={15} />
    <div>
      {#if data.adminConfigured}
        <p class="font-medium">{data.admin ? t(locale, 'admin.signedIn') : t(locale, 'admin.signedOut')}</p>
        <p class="mt-0.5 text-[11px] text-ink-300">{t(locale, 'admin.sessionNote')}</p>
      {:else}
        <p class="font-medium">{t(locale, 'admin.noAuth')}</p>
        <p class="mt-0.5 text-[11px] text-ink-300">{t(locale, 'admin.authSetupDesc')}</p>
      {/if}
      <p class="mt-0.5 text-[11px] text-ink-300">{t(locale, 'admin.readOnlyNotice')}</p>
    </div>
  </div>
</div>

<div class="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
  <div class="stat"><p class="stat-label">{t(locale, 'admin.sourceCounts')}</p><p class="stat-value">{formatNumber(data.meta.counts.tableRecords)}</p><p class="mt-1 text-[10px] text-ink-500">{data.meta.counts.tables} {t(locale, 'database.tables')}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'admin.viUsable')}</p><p class="stat-value">{formatNumber(vi.usableKeys)}</p><p class="mt-1 text-[10px] text-ink-500">/ {formatNumber(vi.matchedKeys)}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'admin.viMissing')}</p><p class="stat-value">{formatNumber(vi.missingKeys)}</p><p class="mt-1 text-[10px] text-ink-500">{vi.conflicts} {t(locale, 'admin.viConflicts')}</p></div>
  <div class="stat"><p class="stat-label">{t(locale, 'home.verifiedMedia')}</p><p class="stat-value">0</p><p class="mt-1 text-[10px] text-ink-500">{t(locale, 'admin.mediaPlaceholder')}</p></div>
</div>

<div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
  <div class="space-y-4">
    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.source')}</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>{t(locale, 'common.file')}</th><th>{t(locale, 'admin.hash')}</th><th>{t(locale, 'admin.size')}</th><th>{t(locale, 'common.status')}</th></tr></thead>
          <tbody>
            {#each data.meta.sourceVerification as source}
              <tr>
                <td class="break-all text-[11px] text-ink-200">{source.file}</td>
                <td class="break-all font-mono text-[9px] text-ink-500">{source.sha256}</td>
                <td class="text-[11px] text-ink-400">{formatBytes(source.bytes)}</td>
                <td><span class="chip chip-jade">{t(locale, 'common.verified')}</span></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-[10px] text-ink-500">{t(locale, 'admin.generatedAt')}: <span class="font-mono">{data.meta.generatedAt}</span></p>
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.translation')}</h2>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="stat"><p class="stat-label">{t(locale, 'admin.rawKeys')}</p><p class="stat-value">{formatNumber(vi.matchedKeys)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.viUsable')}</p><p class="stat-value">{formatNumber(vi.usableKeys)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.crowdinKeys')}</p><p class="stat-value">{formatNumber(sources.crowdin ?? 0)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.secondaryKeys')}</p><p class="stat-value">{formatNumber(sources.secondary ?? 0)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.reuseKeys')}</p><p class="stat-value">{formatNumber(sources['reuse-crowdin'] ?? 0)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.viMissing')}</p><p class="stat-value">{formatNumber(vi.missingKeys)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.contextKeys')}</p><p class="stat-value">{formatNumber(vi.contextKeys)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.viConflicts')}</p><p class="stat-value">{vi.conflicts}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.whitespaceKeys')}</p><p class="stat-value">{data.meta.localization.zhWhitespaceKeys}</p></div>
        <div class="stat"><p class="stat-label">sourceMismatches</p><p class="stat-value">{vi.sourceMismatches}</p></div>
        <div class="stat"><p class="stat-label">targetEqualsSource</p><p class="stat-value">{formatNumber(vi.targetEqualsSource)}</p></div>
        <div class="stat"><p class="stat-label">{t(locale, 'admin.itemDirect')}</p><p class="stat-value">{formatNumber(vi.directItemTranslations ?? 0)}</p></div>
      </div>
      <div class="mt-3">
        <div class="mb-1 flex items-center justify-between text-[10px] text-ink-500"><span>{t(locale, 'home.viCoverage')}</span><span>{((vi.usableKeys / Math.max(vi.matchedKeys, 1)) * 100).toFixed(1)}%</span></div>
        <div class="h-2 overflow-hidden rounded-full bg-ink-800"><div class="h-full rounded-full bg-jade-500" style={`width:${Math.min(100, (vi.usableKeys / Math.max(vi.matchedKeys, 1)) * 100)}%`}></div></div>
      </div>
      <p class="mt-2 text-[10px] text-ink-500">{t(locale, 'admin.localeStatus')}: VI {formatNumber(vi.usableKeys)} · ZH {formatNumber(data.meta.localization.zhRawKeys)} · EN {formatNumber(enKeys)}</p>
      <p class="mt-2 rounded border border-ink-700 bg-ink-850/60 p-2 text-[10px] leading-5 text-ink-400">{t(locale, 'admin.translationPriorityText')}</p>
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.coverage')}</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>{t(locale, 'common.type')}</th><th>{t(locale, 'common.count')}</th><th>{t(locale, 'common.actions')}</th></tr></thead>
          <tbody>
            {#each data.meta.modules as module}
              <tr>
                <td>{module.label}</td>
                <td class="tabular-nums">{formatNumber(module.count)}</td>
                <td><a href={module.href} class="link text-[11px]">{t(locale, 'common.viewAll')} →</a></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.warnings')}</h2>
      <ul class="space-y-2">
        {#each data.meta.warnings as warning}
          <li class="flex items-start gap-2 rounded border border-gold-500/20 bg-gold-500/5 px-2.5 py-2 text-[11px] leading-5 text-ink-300"><Icon name="alert" size={13} className="mt-0.5 shrink-0 text-gold-400" /><span>{warning}</span></li>
        {/each}
      </ul>
      {#if data.emptyTables.length}
        <p class="mt-3 text-[11px] text-ink-400">{t(locale, 'database.empty')}: {data.emptyTables.map((table: any) => table.name).join(', ')}</p>
      {/if}
      {#if data.duplicateTables.length}
        <p class="mt-1 text-[11px] text-ink-400">{t(locale, 'database.duplicateIds')}: {data.duplicateTables.map((table: any) => `${table.name} (${table.duplicateIds})`).join(', ')}</p>
      {:else}
        <p class="mt-1 text-[11px] text-jade-400">{t(locale, 'common.verified')}: {t(locale, 'admin.noDuplicateIds')}</p>
      {/if}
    </section>
  </div>

  <aside class="space-y-4">
    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.architecture')}</h2>
      <ul class="space-y-1.5">
        {#each roadmap as [labelKey, statusKey]}
          <li class="flex items-center justify-between gap-2 border-b border-ink-800/70 py-1.5 text-[11px]">
            <span class="text-ink-300">{t(locale, labelKey)}</span>
            <span class="chip {statusKey === 'admin.readOnly' || statusKey === 'admin.implemented' ? 'chip-jade' : 'chip-missing'}">{t(locale, statusKey)}</span>
          </li>
        {/each}
      </ul>
      <p class="mt-3 rounded border border-ink-700 bg-ink-850/60 p-2 text-[10px] leading-5 text-ink-400">{t(locale, 'admin.importNotReady')}</p>
      <p class="mt-2 text-[10px] leading-5 text-ink-500">{t(locale, 'admin.zipPending')}</p>
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.jsonDryRun')}</h2>
      <p class="mb-2 text-[10px] leading-5 text-ink-500">{t(locale, 'admin.dryRunOnly')}</p>
      <form method="POST" action="?/inspect" enctype="multipart/form-data" class="space-y-2">
        <label class="block">
          <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'admin.pasteJson')}</span>
          <textarea class="input h-32 resize-y font-mono text-[11px]" name="payload" placeholder={'[{"ID":1,"Comment":"example"}]'}></textarea>
        </label>
        <label class="block">
          <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'admin.uploadJson')}</span>
          <input class="input h-auto py-1.5 text-[11px]" type="file" name="file" accept="application/json,.json" />
        </label>
        <button class="btn btn-primary w-full" type="submit"><Icon name="upload" size={14} /> {t(locale, 'admin.inspect')}</button>
      </form>

      {#if form?.actionError}
        <div class="mt-3 rounded border border-ember-500/40 bg-ember-500/10 p-2 text-[11px] text-ember-300">
          {#if form.actionError === 'empty'}JSON payload is empty.
          {:else if form.actionError === 'too-large' || form.actionError === 'file-too-large'}JSON payload exceeds the 1,000,000-byte dry-run limit.
          {:else if form.actionError === 'invalid-json'}Invalid JSON: {form.parseMessage}
          {:else if form.actionError === 'auth-required'}{t(locale, 'admin.authRequired')}
          {:else}{form.actionError}{/if}
        </div>
      {:else if form?.inspect}
        <div class="mt-3 space-y-2 rounded border border-jade-500/30 bg-jade-500/5 p-2.5 text-[11px] text-ink-300">
          <div class="grid grid-cols-2 gap-x-3 gap-y-1">
            <span>{t(locale, 'admin.rows')}: <b class="text-ink-100">{formatNumber(form.inspect.rows)}</b></span>
            <span>{t(locale, 'admin.fields')}: <b class="text-ink-100">{form.inspect.fields.length}</b></span>
            <span>{t(locale, 'admin.duplicateIdsFound')}: <b class="text-ember-300">{form.inspect.duplicateIds}</b></span>
            <span>{t(locale, 'admin.invalidRows')}: <b class="text-ember-300">{form.inspect.invalidRows}</b></span>
          </div>
          <p class="text-[10px] text-ink-500">{form.inspect.rootIsArray ? t(locale, 'admin.arrayRoot') : t(locale, 'admin.objectRoot')} · {t(locale, 'admin.idField')}: <span class="font-mono">{form.inspect.idField ?? '—'}</span> · {formatBytes(form.inspect.bytes)}</p>
          {#if form.inspect.fields.length}
            <div class="flex max-h-24 flex-wrap gap-1 overflow-auto">{#each form.inspect.fields as field}<span class="chip font-mono text-[9px]">{field}</span>{/each}</div>
          {/if}
          {#if form.inspect.duplicateSamples.length}
            <div class="text-[10px] text-ember-300">{t(locale, 'admin.duplicateSamples')}: {form.inspect.duplicateSamples.map((entry: any) => `${entry.id}×${entry.count}`).join(', ')}</div>
          {/if}
          {#if form.inspect.missingIds}
            <div class="text-[10px] text-ember-300">{t(locale, 'admin.missingIds')}: {form.inspect.missingIds}</div>
          {/if}
          {#if form.inspect.fieldDetails.length}
            <div class="overflow-auto rounded border border-ink-700">
              <table class="data-table">
                <thead><tr><th>{t(locale, 'admin.fieldName')}</th><th>{t(locale, 'admin.fieldTypes')}</th><th>{t(locale, 'admin.fieldPresent')}</th><th>{t(locale, 'admin.fieldMissing')}</th><th>{t(locale, 'admin.fieldNulls')}</th><th>{t(locale, 'admin.fieldSamples')}</th></tr></thead>
                <tbody>
                  {#each form.inspect.fieldDetails as field}
                    <tr>
                      <td class="font-mono text-[10px] text-ink-200">{field.name}</td>
                      <td class="text-[10px] text-ink-400">{field.types.map((item: any) => `${item.type}:${item.count}`).join(', ')}</td>
                      <td class="tabular-nums text-[10px]">{field.present}</td>
                      <td class="tabular-nums text-[10px]">{field.missing}</td>
                      <td class="tabular-nums text-[10px]">{field.nulls}</td>
                      <td class="max-w-56 truncate text-[10px] text-ink-500" title={field.samples.join(' · ')}>{field.samples.join(' · ')}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
            {#if form.inspect.fieldDetailsTruncated}<p class="text-[10px] text-ink-500">{t(locale, 'admin.fieldDetailsTruncated')}</p>{/if}
          {/if}
          <JsonBlock value={form.inspect.sample} {locale} label={t(locale, 'admin.dryRunSample')} />
          <p class="text-[10px] text-ink-500">{t(locale, 'admin.noWrites')}</p>
        </div>
      {:else}
        <p class="mt-3 text-[10px] text-ink-600">{t(locale, 'admin.inspectEmpty')}</p>
      {/if}
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.zipAnalysis')}</h2>
      <p class="mb-2 text-[10px] leading-5 text-ink-500">{t(locale, 'admin.zipReadOnlyNotice')}</p>
      <form method="POST" action="?/inspectZip" enctype="multipart/form-data" class="space-y-2">
        <label class="block">
          <span class="mb-1 block text-[10px] uppercase tracking-wider text-ink-500">{t(locale, 'admin.uploadZip')}</span>
          <input class="input h-auto py-1.5 text-[11px]" type="file" name="zip" accept=".zip,application/zip" />
        </label>
        <button class="btn btn-primary w-full" type="submit"><Icon name="upload" size={14} /> {t(locale, 'admin.analyzeZip')}</button>
      </form>
      <p class="mt-2 text-[10px] leading-5 text-ink-600">{t(locale, 'admin.zipLimits')}</p>

      {#if form?.zipError}
        <div class="mt-3 rounded border border-ember-500/40 bg-ember-500/10 p-2 text-[11px] text-ember-300">
          <p class="font-medium">{t(locale, 'admin.zipError')}</p>
          <p class="mt-0.5">
            {#if form.zipError === 'empty'}{t(locale, 'admin.zipEmpty')}
            {:else if form.zipError === 'zip-too-large'}{t(locale, 'admin.zipFileTooLarge')}
            {:else if form.zipError === 'too-many-entries'}{t(locale, 'admin.zipTooManyEntries')}
            {:else if form.zipError === 'total-uncompressed-too-large'}{t(locale, 'admin.zipTotalTooLarge')}
            {:else if form.zipError === 'zip-invalid'}{t(locale, 'admin.zipInvalid')}
            {:else if form.zipError === 'auth-required'}{t(locale, 'admin.authRequired')}
            {:else}{form.zipError}{/if}
          </p>
          {#if form.zipMessage}<p class="mt-1 break-all font-mono text-[10px] text-ember-200/80">{form.zipMessage}</p>{/if}
        </div>
      {:else if form?.zip}
        <div class="mt-3 space-y-2 rounded border border-jade-500/30 bg-jade-500/5 p-2.5 text-[11px] text-ink-300">
          <div class="grid grid-cols-2 gap-x-3 gap-y-1">
            <span>{t(locale, 'admin.zipEntries')}: <b class="text-ink-100">{formatNumber(form.zip.entries)}</b></span>
            <span>{t(locale, 'admin.zipJsonFiles')}: <b class="text-ink-100">{formatNumber(form.zip.jsonEntries)}</b></span>
            <span>{t(locale, 'admin.zipInspected')}: <b class="text-ink-100">{formatNumber(form.zip.inspected)}</b></span>
            <span>{t(locale, 'admin.zipTotalUncompressed')}: <b class="text-ink-100">{formatBytes(form.zip.totalUncompressed)}</b></span>
          </div>
          <p class="text-[10px] text-ink-500">{formatBytes(form.zip.bytes)} ZIP · {t(locale, 'admin.noWrites')}</p>

          {#if form.zip.unsafePaths.length}
            <p class="text-[10px] text-ember-300">{t(locale, 'admin.zipUnsafe')}: {form.zip.unsafePaths.join(', ')}</p>
          {/if}
          {#if form.zip.duplicateEntries.length}
            <p class="text-[10px] text-ember-300">{t(locale, 'admin.zipDuplicates')}: {form.zip.duplicateEntries.join(', ')}</p>
          {/if}
          {#if form.zip.oversizedEntries.length}
            <p class="text-[10px] text-ember-300">{t(locale, 'admin.zipOversized')}: {form.zip.oversizedEntries.map((entry: any) => `${entry.name} (${formatBytes(entry.bytes)})`).join(', ')}</p>
          {/if}
          {#if form.zip.errors.length}
            <div class="rounded border border-ember-500/30 bg-ember-500/5 p-2 text-[10px] text-ember-200">
              <p class="font-medium">{t(locale, 'admin.zipParseErrors')}</p>
              <ul class="mt-1 space-y-0.5">
                {#each form.zip.errors as error}
                  <li class="break-all"><span class="font-mono">{error.name}</span>: {error.code} · {error.message}</li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if form.zip.entryList.length}
            <div class="max-h-48 overflow-auto rounded border border-ink-700">
              <table class="data-table">
                <thead><tr><th>{t(locale, 'admin.zipEntry')}</th><th>{t(locale, 'admin.size')}</th><th>{t(locale, 'admin.zipStatus')}</th></tr></thead>
                <tbody>
                  {#each form.zip.entryList as entry}
                    <tr>
                      <td class="break-all font-mono text-[9px] text-ink-300">{entry.name}</td>
                      <td class="whitespace-nowrap text-[10px] text-ink-500">{formatBytes(entry.originalSize)}</td>
                      <td><span class="chip {zipStatusClass(entry.status)}">{t(locale, zipStatusKey(entry.status))}</span></td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}

          {#if !form.zip.jsonEntries}
            <p class="text-[10px] text-gold-300">{t(locale, 'admin.zipNoJson')}</p>
          {/if}

          {#each form.zip.files as file}
            <details class="rounded border border-ink-700 bg-ink-850/50 p-2">
              <summary class="cursor-pointer break-all font-mono text-[10px] text-ink-200">{file.name} <span class="text-ink-500">· {formatNumber(file.analysis.rows)} {t(locale, 'admin.rows').toLowerCase()} · {formatBytes(file.bytes)}</span></summary>
              <div class="mt-2 space-y-1.5">
                <div class="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
                  <span>{t(locale, 'admin.fields')}: <b class="text-ink-100">{file.analysis.fields.length}</b></span>
                  <span>{t(locale, 'admin.duplicateIdsFound')}: <b class="text-ember-300">{file.analysis.duplicateIds}</b></span>
                  <span>{t(locale, 'admin.invalidRows')}: <b class="text-ember-300">{file.analysis.invalidRows}</b></span>
                  <span>{t(locale, 'admin.missingIds')}: <b class="text-ember-300">{file.analysis.missingIds}</b></span>
                </div>
                <p class="text-[10px] text-ink-500">{file.analysis.rootIsArray ? t(locale, 'admin.arrayRoot') : t(locale, 'admin.objectRoot')} · {t(locale, 'admin.idField')}: <span class="font-mono">{file.analysis.idField ?? '—'}</span></p>
                {#if file.analysis.fields.length}
                  <div class="flex max-h-20 flex-wrap gap-1 overflow-auto">{#each file.analysis.fields as field}<span class="chip font-mono text-[9px]">{field}</span>{/each}</div>
                {/if}
                {#if file.analysis.duplicateSamples.length}
                  <p class="text-[10px] text-ember-300">{t(locale, 'admin.duplicateSamples')}: {file.analysis.duplicateSamples.map((entry: any) => `${entry.id}×${entry.count}`).join(', ')}</p>
                {/if}
                <JsonBlock value={file.analysis.sample} {locale} label={t(locale, 'admin.dryRunSample')} />
              </div>
            </details>
          {/each}
        </div>
      {:else}
        <p class="mt-3 text-[10px] text-ink-600">{t(locale, 'admin.inspectEmpty')}</p>
      {/if}
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.crowdinSync')}</h2>
      <p class="mb-2 text-[10px] leading-5 text-ink-500">{t(locale, 'admin.crowdinDesc')}</p>
      {#if data.crowdinConfigured}
        <p class="mb-2 flex items-center gap-1.5 text-[10px] text-jade-400"><span class="h-1.5 w-1.5 rounded-full bg-jade-400"></span>{t(locale, 'admin.crowdinConfigured')}</p>
        <form method="POST" action="?/syncCrowdin">
          <button class="btn btn-primary w-full" type="submit"><Icon name="refresh" size={14} /> {t(locale, 'admin.crowdinRun')}</button>
        </form>
      {:else}
        <p class="rounded border border-ink-700 bg-ink-850/60 p-2 text-[10px] leading-5 text-ink-400">{t(locale, 'admin.crowdinNotConfigured')}</p>
      {/if}

      {#if form?.crowdinError}
        <div class="mt-3 rounded border border-ember-500/40 bg-ember-500/10 p-2 text-[11px] text-ember-300">
          {#if form.crowdinError === 'not-configured'}{t(locale, 'admin.crowdinNotConfigured')}
          {:else if form.crowdinError === 'auth-required'}{t(locale, 'admin.authRequired')}
          {:else}{t(locale, 'admin.crowdinFetchFailed')}{/if}
          {#if form.crowdinMessage}<p class="mt-1 break-all font-mono text-[10px] text-ember-200/80">{form.crowdinMessage}</p>{/if}
        </div>
      {:else if form?.crowdin}
        <div class="mt-3 space-y-2 rounded border border-jade-500/30 bg-jade-500/5 p-2.5 text-[11px] text-ink-300">
          <div class="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
            <span>{t(locale, 'admin.crowdinStrings')}: <b class="text-ink-100">{formatNumber(form.crowdin.strings)}</b></span>
            <span>{t(locale, 'admin.crowdinTranslations')}: <b class="text-ink-100">{formatNumber(form.crowdin.translations)}</b></span>
            <span>{t(locale, 'admin.crowdinMatched')}: <b class="text-ink-100">{formatNumber(form.crowdin.matchedKeys)}</b></span>
            <span>{t(locale, 'admin.crowdinChanged')}: <b class="text-gold-300">{formatNumber(form.crowdin.changed)}</b></span>
            <span>{t(locale, 'admin.crowdinUnchanged')}: <b class="text-ink-100">{formatNumber(form.crowdin.unchanged)}</b></span>
            <span>{t(locale, 'admin.crowdinAmbiguous')}: <b class="text-ember-300">{formatNumber(form.crowdin.ambiguous)}</b></span>
          </div>
          <p class="text-[10px] text-ink-500">{t(locale, 'admin.crowdinLanguage')}: <span class="font-mono">{form.crowdinLanguage}</span> · {t(locale, 'admin.crowdinFetchedAt')}: <span class="font-mono">{form.crowdinFetchedAt}</span></p>
          {#if form.crowdin.samples.length}
            <div class="max-h-64 overflow-auto rounded border border-ink-700">
              <table class="data-table min-w-[720px]">
                <thead><tr><th>Key</th><th>{t(locale, 'admin.crowdinCurrent')}</th><th>{t(locale, 'admin.crowdinNext')}</th><th>{t(locale, 'common.status')}</th></tr></thead>
                <tbody>
                  {#each form.crowdin.samples as sample}
                    <tr>
                      <td class="font-mono text-[9px] text-ink-400">{sample.key}</td>
                      <td class="max-w-[260px] text-[10px] text-ink-500">{sample.current ?? '—'}</td>
                      <td class="max-w-[260px] text-[10px] text-ink-200">{sample.next ?? (sample.options?.join(' | ') ?? '—')}</td>
                      <td><span class="chip {sample.status === 'ambiguous' ? 'chip-ember' : sample.status === 'new' ? 'chip-jade' : 'chip-gold'}">{sample.status}</span></td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <p class="text-[10px] text-ink-500">{t(locale, 'admin.crowdinNoChanges')}</p>
          {/if}
          <p class="text-[10px] text-ink-500">{t(locale, 'admin.crowdinApplyNotImplemented')}</p>
        </div>
      {/if}
    </section>

    <section class="panel p-4">
      <h2 class="section-title mb-3">{t(locale, 'admin.security')}</h2>
      <ul class="space-y-2 text-[11px] leading-5 text-ink-400">
        {#if data.adminConfigured}
          <li>{data.admin ? t(locale, 'admin.signedIn') : t(locale, 'admin.signedOut')}</li>
          <li>{t(locale, 'admin.sessionNote')}</li>
          <li>{t(locale, 'admin.authRequired')}</li>
        {:else}
          <li>{t(locale, 'admin.noAuth')}</li>
          <li>{t(locale, 'admin.authSetupDesc')}</li>
        {/if}
        <li>{t(locale, 'admin.mediaStatus')}: {t(locale, 'admin.mediaPlaceholder')}</li>
      </ul>
    </section>
  </aside>
</div>
