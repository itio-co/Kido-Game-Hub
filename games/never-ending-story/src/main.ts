import { mount } from 'svelte';
import App from './App.svelte';
import { registerServiceWorker } from './pwa';
import { watchVisualBottom } from './lib/visualInset.ts';
import { pullOnStartup, startBackgroundSync } from './lib/cloudSync';
import { startConnectivity } from './lib/connectivity';
import { hydrateStats } from './lib/offlineStats';
import { handleCallback, isCallback } from './lib/lineAuth';
import { captureInviteFromUrl } from './modules/invite';
import { readCachedGodAccess } from './modules/god-mode';
import { can } from './modules/policy';
import { blockEnabled, cleanUrl, inAppGate } from './lib/inAppBrowser';
import { detectLocale, setLocale } from './lib/i18n';
import InAppBlock from './components/InAppBlock.svelte';
import { startRules } from './modules/rules/client.ts';
import { startSettings } from './modules/settings/client.ts';
import './app.css';
import './modules/theme/themes.css';

watchVisualBottom();

const target = document.getElementById('app');
if (!target) throw new Error('missing #app');

// LINE's in-app browser never runs the game (every player, no flag): reload with `openExternalBrowser=1`,
// or show the open-in-browser screen if LINE keeps the page (the param is already there; do not redirect again).
// Other in-app browsers still need `feature:block-inapp-browser` or `?blockinapp=on`. `?blockinapp=off` does not
// skip LINE. The LINE login return (`/never/callback`) is exempt. Runs before captureInviteFromUrl so `?invite=`
// rides along in the redirect and in the link to copy.
const access = readCachedGodAccess();
const gate = inAppGate({
  ua: navigator.userAgent,
  href: location.href,
  enabled: blockEnabled(location.search, (flag) => can(access?.role, flag as Parameters<typeof can>[1], access ? access.actions : undefined)),
  isCallback: isCallback(),
});

if (gate.action !== 'pass') {
  setLocale(detectLocale(navigator));
  mount(InAppBlock, { target, props: { kind: gate.kind, url: gate.url, userAgent: navigator.userAgent } });
  if (gate.action === 'redirect') location.replace(gate.to);
} else if (isCallback()) {
  // LINE login return (/never/callback?code&state): link or switch the player, then go back into the hash app.
  // replace() drops the one-time code from history.
  void handleCallback().then((back) => location.replace(back), () => location.replace(`${location.pathname.replace(/\/callback$/, '')}/`));
} else {
  // A link that came through LINE keeps `openExternalBrowser=1` / `blockinapp=on`; tidy the address bar.
  if (/[?&](openExternalBrowser|blockinapp)=/.test(location.search)) {
    const clean = new URL(cleanUrl(location.href));
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
  }
  registerServiceWorker();
  // Open Beta: `?invite=CODE` is kept on this device and removed from the address bar before anything reads the URL.
  captureInviteFromUrl();
  // Circuit breaker first (it fast-fails API calls while the server is down), local stats ledger loaded in parallel.
  startConnectivity();
  // Rule overrides God has set (star rules...): cached copy applies at once, then a refresh. Code defaults apply when nothing is set.
  void startRules();
  void startSettings();
  void Promise.all([hydrateStats(), pullOnStartup()]).finally(() => {
    mount(App, { target });
    startBackgroundSync();
  });
}
