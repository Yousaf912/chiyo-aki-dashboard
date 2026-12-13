// Bundles the React app with esbuild into ./dist (index.html + assets/app.js + assets/app.css)
import { build, context } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const options = {
  entryPoints: { app: 'src/main.jsx' },
  bundle: true,
  outdir: 'dist/assets',
  format: 'esm',
  target: ['es2020'],
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch,
  loader: { '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  plugins: [{
    name: 'version-static-assets',
    setup(buildContext) {
      buildContext.onEnd((result) => {
        if (result.errors.length) return;
        const assetVersion = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
        const html = readFileSync('public/index.html', 'utf8')
          .replace('/assets/app.css', `/assets/app.css?v=${assetVersion('dist/assets/app.css')}`)
          .replace('/assets/app.js', `/assets/app.js?v=${assetVersion('dist/assets/app.js')}`);
        writeFileSync('dist/index.html', html);
      });
    },
  }],
  logLevel: 'info',
};

function copyStatic() {
  mkdirSync('dist', { recursive: true });
  const html = readFileSync('public/index.html', 'utf8');
  writeFileSync('dist/index.html', html);
  try { cpSync('public/favicon.svg', 'dist/favicon.svg'); } catch {}
  cpSync('public/logo-light.png', 'dist/logo-light.png');
  cpSync('public/logo-dark.png', 'dist/logo-dark.png');
}

if (watch) {
  rmSync('dist', { recursive: true, force: true });
  copyStatic();
  const ctx = await context(options);
  await ctx.watch();
  console.log('Watching src/ ...');
} else {
  rmSync('dist', { recursive: true, force: true });
  copyStatic();
  await build(options);
}
