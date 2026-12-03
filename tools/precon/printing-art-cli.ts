// `node tools/precon/printing-art-cli.ts --snapshots <dir> [--report <file>]`: stores in each precon snapshot the pictures of the printings its
// decklist names, asked of Scryfall (network: a GitHub runner, never a cloud session), and says what happened to each. Used by the workflow
// "Precon printings". The workspace packages are written for a bundler: the hooks of tools/corpus/register.ts must be in place first.

import '../corpus/register.ts';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: { snapshots: { type: 'string' }, report: { type: 'string' } },
});
if (values.snapshots === undefined) {
  process.stderr.write('usage: printing-art-cli.ts --snapshots <dir> [--report <file>]\n');
  process.exit(2);
}
try {
  const { createRequestQueue } = await import('@commander-arena/cards');
  const { refreshPrintingArt } = await import('./printing-art.ts');
  const queue = createRequestQueue({
    fetch: (url, init) => fetch(url, init),
    now: () => performance.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    userAgent:
      'commander-arena-precon-printings/1 (+https://github.com/pliniosilveira/commander-arena)',
  });
  const outcomes = await refreshPrintingArt(values.snapshots, queue);
  const lines = outcomes.map((o) => `- ${o.id}: ${o.status}, ${o.detail}`);
  const updated = outcomes.filter((o) => o.status === 'updated').length;
  const failed = outcomes.filter((o) => o.status === 'failed').length;
  const text = `Pictures: ${updated} of ${outcomes.length} precon(s) updated, ${failed} failed\n\n${lines.join('\n')}\n`;
  process.stdout.write(text);
  if (values.report !== undefined) await writeFile(values.report, text);
} catch (error) {
  process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
