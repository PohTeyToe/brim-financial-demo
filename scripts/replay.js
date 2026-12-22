// Recompute an exported run and check it: npm run replay -- ballast-events.json
import { readFileSync } from 'node:fs'; import { isDeepStrictEqual } from 'node:util'; import { exportRun, replay } from '../src/ledger.js';
const run = JSON.parse(readFileSync(process.argv[2], 'utf8')), again = exportRun(run.deliveries);
console.table(replay(run.deliveries).steps); console.log(again.expected);
if (!isDeepStrictEqual(again, run)) { console.error('MISMATCH: the file does not match a fresh replay.'); process.exit(1); } console.log('Match.');
