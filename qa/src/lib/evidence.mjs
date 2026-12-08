import path from 'node:path';
import { ensureDir, relativeTo, safeFilename } from './fs-utils.mjs';

export class Evidence {
  constructor(paths) {
    this.paths = paths;
    ensureDir(paths.screenshots);
    ensureDir(paths.traces);
    ensureDir(paths.logs);
  }

  screenshotPath(testId, label = 'failure', attempt = 1) {
    const name = `${safeFilename(testId)}-${safeFilename(label)}-a${attempt}.png`;
    return path.join(this.paths.screenshots, name);
  }

  tracePath(testId, attempt = 1) {
    const name = `${safeFilename(testId)}-trace-a${attempt}.zip`;
    return path.join(this.paths.traces, name);
  }

  artifactPath(name) {
    return path.join(this.paths.logs, safeFilename(name));
  }

  async screenshot(page, testId, label = 'failure', options = {}) {
    const attempt = options.attempt ?? 1;
    const fullPage = options.fullPage ?? false;
    const file = this.screenshotPath(testId, label, attempt);
    try {
      await page.screenshot({ path: file, fullPage, animations: 'disabled', timeout: 15000 });
      return {
        path: relativeTo(this.paths.runDir, file),
        absolutePath: file,
        label,
        fullPage
      };
    } catch {
      return null;
    }
  }

  async saveTrace(context, testId, attempt = 1) {
    const file = this.tracePath(testId, attempt);
    try {
      await context.tracing.stop({ path: file });
      return {
        path: relativeTo(this.paths.runDir, file),
        absolutePath: file
      };
    } catch {
      return null;
    }
  }

  async discardTrace(context) {
    try {
      await context.tracing.stop();
    } catch {
      // Trace may not have been started.
    }
  }
}
