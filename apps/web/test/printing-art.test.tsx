/**
 * The pictures of the printings a deck's list names, stored with the deck so the board draws them at once (`printing-art.ts`): a precon
 * snapshot's and a saved deck's map, the import that fills it, the deck screen that changes it, and the board that reads it. SYNTHETIC
 * cards, sets and links of the Scryfall image host's shape; the fetch is a fake.
 */
import type { PrintingArtMap, QueueOutcome, QueueRequest } from '@commander-arena/cards';
import { fetchPrintingArt } from '@commander-arena/cards';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { MemoryDeckStore } from '../src/import';
import { savePickedPrinting, storeListedArt } from '../src/import/printing-art';
import { startOptionsFor } from '../src/precons';
import { Art } from '../src/ui/board/art';
import { setGameImages } from '../src/ui/board/deck-images';
import { setGamePrintings } from '../src/ui/board/deck-printings';
import {
  REMEMBERED,
  rememberPrintingArt,
  resetRememberedPrintingArt,
  setGamePrintingArt,
  storedPrintingArt,
} from '../src/ui/board/printing-art';
import { type CardPrint, printArtOf } from '../src/ui/import/card-prints';
import { niceCommanderArt } from '../src/ui/import/nice-art';
import { playableSnapshot, preconsOf } from './precons-helpers';

const HOST = 'https://cards.scryfall.io';
const entry = (name: string, id: string) => ({
  name,
  normal: `${HOST}/normal/${id}.jpg`,
  artCrop: `${HOST}/art_crop/${id}.jpg`,
});
const LIST = [
  'Commander',
  '1 SYNTHETIC Zed (zzz) 6',
  '',
  'Deck',
  '1 SYNTHETIC Alpha (zzz) 12',
  '1 SYNTHETIC Plain',
  '',
].join('\n');

const print = (over: Partial<CardPrint>): CardPrint => ({
  id: 'x',
  setCode: 'ZZZ',
  setName: 'SYNTHETIC Set',
  collector: '1',
  released: '2026-01-01',
  rarity: 'mythic',
  frames: [],
  foilOnly: false,
  renamed: false,
  small: null,
  normal: `${HOST}/normal/picked.jpg`,
  large: `${HOST}/large/picked.jpg`,
  artCrop: `${HOST}/art_crop/picked.jpg`,
  ...over,
});

/** A storage of this test only, so what the board remembers starts empty. */
function fakeStorage(): Map<string, string> {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  resetRememberedPrintingArt();
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetRememberedPrintingArt();
});

describe('the board draws a listed printing', () => {
  const html = (name: string, version: 'normal' | 'art_crop' = 'normal') =>
    renderToStaticMarkup(
      <Art name={name} isToken={false} version={version} className="pic" owner={0} />,
    );

  test('at once from the links stored with the deck', () => {
    fakeStorage();
    setGamePrintings([LIST]);
    setGameImages([[]]);
    setGamePrintingArt([
      { 'zzz/6': entry('SYNTHETIC Zed', 'zed'), 'zzz/12': entry('SYNTHETIC Alpha', 'alpha') },
    ]);
    expect(html('SYNTHETIC Zed')).toContain(`${HOST}/normal/zed.jpg`);
    expect(html('SYNTHETIC Alpha', 'art_crop')).toContain(`${HOST}/art_crop/alpha.jpg`);
  });

  test('waits for the lookup when the deck stores none, as before', () => {
    fakeStorage();
    setGamePrintings([LIST]);
    setGamePrintingArt([{}]);
    expect(html('SYNTHETIC Zed')).toBe('');
  });

  test('a stored printing of another card is not drawn: the card is drawn by name', () => {
    fakeStorage();
    setGamePrintings([LIST]);
    setGamePrintingArt([{ 'zzz/6': entry('SYNTHETIC Other', 'other') }]);
    const drawn = html('SYNTHETIC Zed');
    expect(drawn).not.toContain('other.jpg');
    // Not pending: `null` sends it to the stored default picture or the lookup by name (none for a SYNTHETIC name).
    expect(storedPrintingArt(0, { set: 'zzz', collector: '6' }, 'SYNTHETIC Zed', 'normal')).toBe(
      null,
    );
  });

  test('at once from a lookup this browser remembered, which survives a reload and is bounded', () => {
    const data = fakeStorage();
    setGamePrintings([LIST]);
    setGamePrintingArt([{}]);
    rememberPrintingArt({ set: 'zzz', collector: '6' }, 'SYNTHETIC Zed', {
      normal: `${HOST}/normal/zed.jpg`,
      art_crop: `${HOST}/art_crop/zed.jpg`,
    });
    resetRememberedPrintingArt();
    expect(html('SYNTHETIC Zed')).toContain(`${HOST}/normal/zed.jpg`);
    for (let i = 0; i < REMEMBERED + 5; i += 1) {
      rememberPrintingArt({ set: 'yyy', collector: String(i) }, 'SYNTHETIC Filler', {
        normal: `${HOST}/normal/${i}.jpg`,
      });
    }
    const kept = JSON.parse(data.get('commander-arena.printing-art') ?? '{}');
    expect(Object.keys(kept)).toHaveLength(REMEMBERED);
    expect(kept['zzz/6']).toBeUndefined();
  });

  test('a game registers the map of each seat from its snapshot', async () => {
    fakeStorage();
    const snapshot = await playableSnapshot('a');
    const art: PrintingArtMap = { 'zzz/1': entry('Forest', 'forest') };
    const precons = preconsOf([{ ...snapshot, printingArt: art }, await playableSnapshot('b')]);
    const result = await startOptionsFor(precons, {
      seed: 1,
      humanDeck: 'a',
      aiDeck: 'b',
      allowHidden: false,
    });
    expect(result.ok).toBe(true);
    const printing = { set: 'zzz', collector: '1' };
    expect(storedPrintingArt(0, printing, 'Forest', 'normal')).toBe(`${HOST}/normal/forest.jpg`);
    expect(storedPrintingArt(1, printing, 'Forest', 'normal')).toBeUndefined();
  });
});

describe('an imported deck keeps the pictures of its printings', () => {
  const answering = () => {
    const requests: QueueRequest[] = [];
    const queue = {
      async request(request: QueueRequest): Promise<QueueOutcome> {
        requests.push(request);
        const ids = (request.json as { identifiers: { set: string; collector_number: string }[] })
          .identifiers;
        const names: Record<string, string> = { '6': 'SYNTHETIC Zed', '12': 'SYNTHETIC Alpha' };
        const data = ids.map((id) => ({
          name: names[id.collector_number],
          set: id.set,
          collector_number: id.collector_number,
          image_uris: { normal: `${HOST}/normal/${id.collector_number}.jpg` },
        }));
        return { kind: 'response', status: 200, ok: true, attempts: 1, json: { data } };
      },
    };
    return {
      requests,
      fetchArt: (wanted: Parameters<typeof fetchPrintingArt>[1]) => fetchPrintingArt(queue, wanted),
    };
  };

  test('asked by set and number after the import, and saved with the deck', async () => {
    const decks = new MemoryDeckStore(() => 1_000);
    const saved = await decks.save({ name: 'Mine', text: LIST });
    const { requests, fetchArt } = answering();
    await storeListedArt(decks, saved, fetchArt);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe('https://api.scryfall.com/cards/collection');
    expect(requests[0]?.json).toEqual({
      identifiers: [
        { set: 'zzz', collector_number: '6' },
        { set: 'zzz', collector_number: '12' },
      ],
    });
    const [deck] = await decks.list();
    expect(deck?.printingArt).toEqual({
      'zzz/6': { name: 'SYNTHETIC Zed', normal: `${HOST}/normal/6.jpg`, artCrop: null },
      'zzz/12': { name: 'SYNTHETIC Alpha', normal: `${HOST}/normal/12.jpg`, artCrop: null },
    });
    // Saved again (a later report of the same import): nothing is asked again, and the pictures stay.
    const again = await decks.save({ name: 'Mine', text: LIST });
    await storeListedArt(decks, again, fetchArt);
    expect(requests).toHaveLength(1);
    expect((await decks.list())[0]?.printingArt).toEqual(deck?.printingArt);
  });

  test('a failed fetch does not fail the import: the deck is saved without pictures', async () => {
    const decks = new MemoryDeckStore(() => 1_000);
    const saved = await decks.save({ name: 'Mine', text: LIST });
    await expect(
      storeListedArt(decks, saved, async () => {
        throw new Error('offline');
      }),
    ).resolves.toBeUndefined();
    const [deck] = await decks.list();
    expect(deck?.text).toBe(LIST);
    expect(deck?.printingArt).toBeUndefined();
  });

  test('with the special-frame option, the commander keeps the special printing picked, not asked again', async () => {
    const plain = LIST.replace(' (zzz) 6', '');
    const special = print({ setCode: 'SPC', collector: '7', frames: ['Borderless'] });
    const nice = await niceCommanderArt(plain, async () => [special]);
    expect(nice.text).toContain('SYNTHETIC Zed (spc) 7');
    const decks = new MemoryDeckStore(() => 1_000);
    const saved = await decks.save({ name: 'Mine', text: nice.text });
    const { requests, fetchArt } = answering();
    await storeListedArt(decks, saved, fetchArt, nice.art);
    expect((requests[0]?.json as { identifiers: unknown[] } | undefined)?.identifiers).toEqual([
      { set: 'zzz', collector_number: '12' },
    ]);
    expect((await decks.list())[0]?.printingArt?.['spc/7']).toEqual({
      name: 'SYNTHETIC Zed',
      normal: `${HOST}/normal/picked.jpg`,
      artCrop: `${HOST}/art_crop/picked.jpg`,
    });
  });
});

describe('a printing picked on the deck screen', () => {
  async function savedWithArt() {
    const decks = new MemoryDeckStore(() => 1_000);
    const saved = await decks.save({ name: 'Mine', text: LIST });
    await decks.addPrintingArt(saved.id, {
      'zzz/6': entry('SYNTHETIC Zed', 'zed'),
      'zzz/12': entry('SYNTHETIC Alpha', 'alpha'),
    });
    return decks;
  }

  test("of a card of the deck replaces the old printing's picture, with the links of the search", async () => {
    const decks = await savedWithArt();
    const picked = print({ setCode: 'NEW', collector: '3' });
    const text = LIST.replace('SYNTHETIC Alpha (zzz) 12', 'SYNTHETIC Alpha (new) 3');
    await savePickedPrinting(decks, 'Mine', text, printArtOf('SYNTHETIC Alpha', picked));
    const art = (await decks.list())[0]?.printingArt;
    expect(art?.['zzz/12']).toBeUndefined();
    expect(art?.['new/3']).toEqual({
      name: 'SYNTHETIC Alpha',
      normal: `${HOST}/normal/picked.jpg`,
      artCrop: `${HOST}/art_crop/picked.jpg`,
    });
    expect(art?.['zzz/6']).toEqual(entry('SYNTHETIC Zed', 'zed'));
  });

  test('of the commander does the same', async () => {
    const decks = await savedWithArt();
    const picked = print({ setCode: 'NEW', collector: '9' });
    const text = LIST.replace('SYNTHETIC Zed (zzz) 6', 'SYNTHETIC Zed (new) 9');
    await savePickedPrinting(decks, 'Mine', text, printArtOf('SYNTHETIC Zed', picked));
    const art = (await decks.list())[0]?.printingArt;
    expect(Object.keys(art ?? {}).sort()).toEqual(['new/9', 'zzz/12']);
  });
});
