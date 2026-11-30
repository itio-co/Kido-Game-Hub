import { mount } from 'svelte';
import App from './App.svelte';
import { registerServiceWorker } from './pwa';
import { watchVisualBottom } from './lib/visualInset.ts';
import { pullOnStartup, startBackgroundSync } from './lib/cloudSync';
import { handleCallback, isCallback } from './lib/lineAuth';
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
  void pullOnStartup().finally(() => {
    mount(App, { target });
    startBackgroundSync();
  });
}
