import { mount } from 'svelte';
import App from './App.svelte';
import { registerServiceWorker } from './pwa';
import { watchVisualBottom } from './lib/visualInset.ts';
import { pullOnStartup, startBackgroundSync } from './lib/cloudSync';
import { startConnectivity } from './lib/connectivity';
import { hydrateStats } from './lib/offlineStats';
import { handleCallback, isCallback } from './lib/lineAuth';
import { captureInviteFromUrl } from './modules/invite';
import { startRules } from './modules/rules/client.ts';
import { startSettings } from './modules/settings/client.ts';
import './app.css';
import './modules/theme/themes.css';

watchVisualBottom();

const target = document.getElementById('app');
if (!target) throw new Error('missing #app');

if (isCallback()) {
  // LINE login return (/never/callback?code&state): link or switch the player, then go back into the hash app.
  // replace() drops the one-time code from history.
  void handleCallback().then((back) => location.replace(back), () => location.replace(`${location.pathname.replace(/\/callback$/, '')}/`));
} else {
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
