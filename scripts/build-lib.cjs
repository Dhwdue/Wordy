const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const code = esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: ['scripts/library-entry.mjs'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'Vocab',
  banner: { js: '// Generated from the domain modules by npm run build:lib.' },
  footer: { js: "if (typeof module !== 'undefined') module.exports = Vocab;" },
  target: 'es2020',
}).outputFiles[0].text;
const file = path.join(root, 'lib.js');
if (process.argv.includes('--check')) {
  if (code !== fs.readFileSync(file, 'utf8')) throw new Error('Regenerate lib.js with npm run build:lib.');
} else {
  fs.writeFileSync(file, code);
}
