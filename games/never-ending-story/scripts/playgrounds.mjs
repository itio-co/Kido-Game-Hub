// Playgrounds (nes-admin-playgrounds-menu): build the standalone Kido UI Playground in playgrounds/kido-ui/ (base './',
// importing @itio/kido-ui from npm since nes-use-kido-ui-npm) into dist/playgrounds/kido-ui/, so NES serves it at
// <app base>/playgrounds/kido-ui/.
import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const gameDir = path.resolve(import.meta.dirname, '..');

/** Playground id -> folder (relative to the game dir) holding its vite.config.ts. Add future playgrounds here. */
export const PLAYGROUND_BUILDS = [{ id: 'kido-ui', dir: 'playgrounds/kido-ui' }];

export function playgroundsPlugin() {
  let outDir = '';
  let isBuild = false;
  return {
    name: 'nesg-playgrounds',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      isBuild = config.command === 'build';
    },
    async closeBundle() {
      if (!isBuild) return;
      for (const pg of PLAYGROUND_BUILDS) {
        const pgDir = path.join(gameDir, pg.dir);
        if (!fs.existsSync(path.join(pgDir, 'index.html'))) this.error('playground ' + pg.id + ': missing ' + pg.dir + '/index.html');
        const to = path.join(outDir, 'playgrounds', pg.id);
        await build({ configFile: path.join(pgDir, 'vite.config.ts'), root: pgDir, logLevel: 'warn', build: { outDir: to, emptyOutDir: true } });
        if (!fs.existsSync(path.join(to, 'index.html'))) this.error('playground ' + pg.id + ': missing ' + to + '/index.html');
      }
    },
    // Dev / preview servers run at the site root: map /playgrounds/<id>[/] to its index.html like the Worker does.
    configureServer(server) {
      server.middlewares.use(playgroundIndexMiddleware(path.join(gameDir, 'public')));
    },
    configurePreviewServer(server) {
      server.middlewares.use(playgroundIndexMiddleware(outDir || path.join(gameDir, 'dist')));
    },
  };
}

function playgroundIndexMiddleware(root) {
  return (req, _res, next) => {
    const m = /^\/playgrounds\/([a-z0-9-]+)\/?(\?.*)?$/.exec(req.url ?? '');
    if (m && fs.existsSync(path.join(root, 'playgrounds', m[1], 'index.html'))) req.url = '/playgrounds/' + m[1] + '/index.html' + (m[2] ?? '');
    next();
  };
}
