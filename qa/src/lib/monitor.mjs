const MAX_ITEMS = 60;

function clip(value, length = 500) {
  const text = String(value ?? '');
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

export function attachMonitor(page) {
  const consoleErrors = [];
  const consoleWarnings = [];
  const pageErrors = [];
  const badResponses = [];
  const requestFailures = [];

  const onConsole = (message) => {
    const entry = {
      type: message.type(),
      text: clip(message.text()),
      location: message.location()
    };
    if (message.type() === 'error') {
      if (consoleErrors.length < MAX_ITEMS) consoleErrors.push(entry);
    } else if (message.type() === 'warning' && consoleWarnings.length < MAX_ITEMS) {
      consoleWarnings.push(entry);
    }
  };

  const onPageError = (error) => {
    if (pageErrors.length < MAX_ITEMS) {
      pageErrors.push({
        message: clip(error?.message ?? error),
        stack: clip(error?.stack ?? '', 1200)
      });
    }
  };

  const onResponse = (response) => {
    if (response.status() < 400) return;
    if (badResponses.length >= MAX_ITEMS) return;
    badResponses.push({
      status: response.status(),
      url: response.url(),
      resourceType: response.request().resourceType(),
      method: response.request().method()
    });
  };

  const onRequestFailed = (request) => {
    const failure = request.failure()?.errorText ?? 'request failed';
    if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/i.test(failure)) return;
    if (requestFailures.length >= MAX_ITEMS) return;
    requestFailures.push({
      url: request.url(),
      resourceType: request.resourceType(),
      failure: clip(failure, 300)
    });
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  page.on('requestfailed', onRequestFailed);

  return {
    snapshot() {
      return {
        consoleErrors: [...consoleErrors],
        consoleWarnings: [...consoleWarnings],
        pageErrors: [...pageErrors],
        badResponses: [...badResponses],
        requestFailures: [...requestFailures]
      };
    },
    hasProblems() {
      return pageErrors.length > 0 || consoleErrors.length > 0 || badResponses.length > 0 || requestFailures.length > 0;
    },
    reset() {
      consoleErrors.length = 0;
      consoleWarnings.length = 0;
      pageErrors.length = 0;
      badResponses.length = 0;
      requestFailures.length = 0;
    },
    detach() {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('response', onResponse);
      page.off('requestfailed', onRequestFailed);
    }
  };
}
