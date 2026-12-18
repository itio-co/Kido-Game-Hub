// Playgrounds (nes-admin-playgrounds-menu): build the standalone packages/kido-ui demo (base './') and copy it into
// dist/playgrounds/kido-ui/, so NES serves it at <app base>/playgrounds/kido-ui/. kido-ui itself stays decoupled:
// it knows nothing about NES; this plugin only runs its existing build:demo script and copies dist-demo/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const gameDir = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(gameDir, '../..');

/** Playground id -> package whose dist-demo/ is copied to dist/playgrounds/<id>/. Add future demos here. */
export const PLAYGROUND_BUILDS = [{ id: 'kido-ui', pkg: 'packages/kido-ui', workspace: '@itio/kido-ui' }];

export function playgroundsPlugin() {
  let outDir = '';
  let isBuild = false;
  return {
    name: 'nesg-playgrounds',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      isBuild = config.command === 'build';
    },
    closeBundle() {
      if (!isBuild) return;
      for (const pg of PLAYGROUND_BUILDS) {
        const pkgDir = path.join(repoRoot, pg.pkg);
        if (!fs.existsSync(path.join(pkgDir, 'package.json'))) continue; // package not in this checkout
        execFileSync('npm', ['run', 'build:demo', '-w', pg.workspace], { cwd: repoRoot, stdio: 'inherit' });
        const from = path.join(pkgDir, 'dist-demo');
        if (!fs.existsSync(path.join(from, 'index.html'))) this.error('playground ' + pg.id + ': missing ' + from + '/index.html');
        const to = path.join(outDir, 'playgrounds', pg.id);
        fs.rmSync(to, { recursive: true, force: true });
        fs.cpSync(from, to, { recursive: true });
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
