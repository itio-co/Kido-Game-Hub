import { mount } from 'svelte';
import App from './App.svelte';
import { registerServiceWorker } from './pwa';
import { watchVisualBottom } from './lib/visualInset.ts';
import { pullOnStartup, startBackgroundSync } from './lib/cloudSync';
import { startConnectivity } from './lib/connectivity';
import { hydrateStats } from './lib/offlineStats';
import { handleCallback, isCallback } from './lib/lineAuth';
import { captureInviteFromUrl } from './modules/invite';
import { resolveChallengeRoomFromLocation } from './modules/share/challengeRoom';
import { readCachedGodAccess } from './modules/god-mode';
import { can } from './modules/policy';
import { blockEnabled, cleanUrl, inAppGate } from './lib/inAppBrowser';
import { detectLocale, setLocale } from './lib/i18n';
import InAppBlock from './components/InAppBlock.svelte';
import { startRules } from './modules/rules/client.ts';
import { startSettings } from './modules/settings/client.ts';
import { startProfiles } from './modules/profile/client.ts';
import './app.css';
import './modules/theme/themes.css';

watchVisualBottom();

const target = document.getElementById('app');
if (!target) throw new Error('missing #app');

// LINE's in-app browser never runs the game, for anyone (`nes-block-line-inapp-browser`). Other in-app browsers
// (Facebook...) do not run the game while `feature:block-inapp-browser` is on for this device:
// LINE is sent to the default browser (`openExternalBrowser=1`), everything else gets an "open in your browser" screen.
// Runs before captureInviteFromUrl so `?invite=` rides along in the redirect and in the link to copy.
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
  // Challenge Room short link /never/c/:code: resolve it to the legacy challenge hash before the app mounts.
  const challengeRoomReady = resolveChallengeRoomFromLocation().catch(() => false);
  // Circuit breaker first (it fast-fails API calls while the server is down), local stats ledger loaded in parallel.
  startConnectivity();
  // Rule overrides God has set (star rules...): cached copy applies at once, then a refresh. Code defaults apply when nothing is set.
  void startRules();
  void startSettings();
  // Profiles God stored (module profile): cached copy applies at once, then a refresh. Code defaults apply when nothing is set.
  void startProfiles();
  void Promise.all([hydrateStats(), pullOnStartup(), challengeRoomReady]).finally(() => {
    mount(App, { target });
    startBackgroundSync();
  });
}
