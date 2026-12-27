/**
 * @module sync-ui
 * Copies reusable UI kit assets from node_modules/grechka into DuMon.
 */
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const src = 'node_modules/grechka';
if (!existsSync(src)) {
  process.exit(0);
}

for (const rel of ['css/tokens.css', 'css/base.css', 'css/utilities.css', 'css/components', 'js/ui/kit', 'kit.html']) {
  cpSync(join(src, rel), rel, { recursive: true, force: true });
}
console.log('Synced UI kit from node_modules/grechka');
