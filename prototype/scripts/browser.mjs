// One place that decides which Chromium the browser scripts use.
//   1. CHROME (or PW_CHROMIUM) if set: an explicit path wins.
//   2. The Windows Playwright download this team's machines have, when that file exists.
//   3. Otherwise Playwright's own bundled Chromium (what `npx playwright install chromium` fetches, and what CI uses).
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export function chromiumPath() {
  const fromEnv = process.env.CHROME || process.env.PW_CHROMIUM;
  if (fromEnv) return fromEnv;
  const win = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
  return process.env.LOCALAPPDATA && existsSync(win) ? win : undefined;
}

export function launchBrowser(options = {}) {
  const executablePath = chromiumPath();
  return chromium.launch(executablePath ? { executablePath, ...options } : options);
}
