// The pictures of the listed printings of the precons of the app. Every deck, card, set and link here is SYNTHETIC: nothing was fetched;
// the fetch is a fake that answers like Scryfall's `/cards/collection`.

import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequestQueue } from '@commander-arena/cards';
import { describe, expect, test } from 'vitest';
import { refreshPrintingArt } from './printing-art.ts';

const LIST = 'Commander\n1x SYNTHETIC Zed (zzz) 6\n\nMainboard\n1x SYNTHETIC Alpha (zzz) 12';

interface FakeCard {
  readonly name: string;
  readonly normal: string;
}

/** A request queue over a fake fetch that answers each identifier from `cards` (by `set/number`), or fails. */
function fakeQueue(cards: Readonly<Record<string, FakeCard>>, fail = false) {
  let time = 0;
  const bodies: unknown[] = [];
  const queue = createRequestQueue({
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    maxErrorRetries: 0,
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init.body)) as {
        identifiers: { set: string; collector_number: string }[];
      };
      bodies.push(body);
      if (fail) return new Response('', { status: 503 });
      const data = body.identifiers.flatMap((id) => {
        const card = cards[`${id.set}/${id.collector_number}`];
        return card === undefined
          ? []
          : [
              {
                name: card.name,
                set: id.set,
                collector_number: id.collector_number,
                image_uris: { normal: card.normal, art_crop: card.normal },
              },
            ];
      });
      return new Response(JSON.stringify({ object: 'list', data }), { status: 200 });
    },
  });
  return { queue, bodies };
}

async function setup() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'printing-art-'));
  const file = path.join(dir, 'zed.json');
  await writeFile(
    file,
    JSON.stringify({ id: 'zed', name: 'Zed', decklist: LIST, cards: [{ name: 'kept' }] }),
  );
  return { dir, file };
}

describe('the pictures of the printings of a precon', () => {
  test('are asked by set and number and written in printingArt, nothing else changed', async () => {
    const { dir, file } = await setup();
    const { queue, bodies } = fakeQueue({
      'zzz/6': { name: 'SYNTHETIC Zed', normal: 'https://cards.scryfall.io/normal/zed.jpg' },
      'zzz/12': { name: 'SYNTHETIC Alpha', normal: 'https://cards.scryfall.io/normal/alpha.jpg' },
    });
    const [outcome] = await refreshPrintingArt(dir, queue);
    expect(outcome?.status).toBe('updated');
    expect(bodies).toEqual([
      {
        identifiers: [
          { set: 'zzz', collector_number: '6' },
          { set: 'zzz', collector_number: '12' },
        ],
      },
    ]);
    const written = JSON.parse(await readFile(file, 'utf8'));
    expect(written.cards).toEqual([{ name: 'kept' }]);
    expect(written.decklist).toBe(LIST);
    expect(written.printingArt).toEqual({
      'zzz/12': {
        name: 'SYNTHETIC Alpha',
        normal: 'https://cards.scryfall.io/normal/alpha.jpg',
        artCrop: 'https://cards.scryfall.io/normal/alpha.jpg',
      },
      'zzz/6': {
        name: 'SYNTHETIC Zed',
        normal: 'https://cards.scryfall.io/normal/zed.jpg',
        artCrop: 'https://cards.scryfall.io/normal/zed.jpg',
      },
    });
    const again = await refreshPrintingArt(dir, queue);
    expect(again[0]?.status).toBe('unchanged');
  });

  test('leave out a printing of another card and a link off the image host', async () => {
    const { dir, file } = await setup();
    const { queue } = fakeQueue({
      'zzz/6': { name: 'SYNTHETIC Other', normal: 'https://cards.scryfall.io/normal/other.jpg' },
      'zzz/12': { name: 'SYNTHETIC Alpha', normal: 'https://example.invalid/alpha.jpg' },
    });
    await refreshPrintingArt(dir, queue);
    expect(JSON.parse(await readFile(file, 'utf8')).printingArt).toEqual({});
  });

  test('a failed request leaves the file as it was', async () => {
    const { dir, file } = await setup();
    const before = await readFile(file, 'utf8');
    const { queue } = fakeQueue({}, true);
    const [outcome] = await refreshPrintingArt(dir, queue);
    expect(outcome?.status).toBe('failed');
    expect(await readFile(file, 'utf8')).toBe(before);
  });
});
