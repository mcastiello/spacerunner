import { log } from 'node:console';
import { cp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { argv } from 'node:process';
import { build, context } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const outdir = join(root, 'dist');
const development = argv.includes('--dev');

await rm(outdir, { recursive: true, force: true });
await Promise.all(
  ['index.html', 'manifest.webmanifest', 'assets', 'css'].map((path) =>
    cp(join(root, path), join(outdir, path), { recursive: true }),
  ),
);

const options = {
  absWorkingDir: root,
  entryPoints: { game: 'src/main.tsx' },
  outdir,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: !development,
  sourcemap: development,
  logLevel: 'info',
};

if (development) {
  const server = await context(options);
  await server.watch();
  const { port } = await server.serve({ host: '127.0.0.1', servedir: outdir });
  log(`Space Runner is running at http://127.0.0.1:${port}/`);
} else {
  await build(options);
}
