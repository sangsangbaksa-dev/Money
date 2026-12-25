// Playwright waitForFunction treats a returned Promise itself as truthy.
// Poll the resolved registration state in Node so installation must really finish.
export async function waitForWaitingWorker(page, timeout = 30000) {
  const until = Date.now() + timeout;
  let state;
  do {
    state = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return { waiting: r?.waiting?.state ?? null, installing: r?.installing?.state ?? null, active: r?.active?.state ?? null };
    });
    if (state.waiting === 'installed') return state;
    await new Promise(resolve => setTimeout(resolve, 100));
  } while (Date.now() < until);
  throw new Error('Service worker did not actually reach waiting state: ' + JSON.stringify(state));
}
