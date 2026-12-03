// The pictures of the printings a list names. Every card, set and link here is SYNTHETIC: nothing was fetched from Scryfall.
import { describe, expect, test } from 'vitest';
import {
  fetchPrintingArt,
  listedPrintings,
  printingArtFromCollection,
  type QueueOutcome,
  type QueueRequest,
} from '../src/index';

const card = (name: string, set: string, collector: string, host = 'cards.scryfall.io') => ({
  object: 'card',
  name,
  set,
  collector_number: collector,
  image_uris: {
    normal: `https://${host}/normal/${set}-${collector}.jpg`,
    art_crop: `https://${host}/art_crop/${set}-${collector}.jpg`,
  },
});

describe('listedPrintings', () => {
  test('are the commander and main lines that name a set and number, once each', () => {
    const text =
      'Commander\n1x SYNTHETIC Zed (ZZZ) 6\n\nMainboard\n1x SYNTHETIC Alpha (zzz) 12\n1x SYNTHETIC Plain\n2x SYNTHETIC Alpha (zzz) 12';
    expect(listedPrintings(text)).toEqual([
      { name: 'SYNTHETIC Zed', set: 'zzz', collector: '6' },
      { name: 'SYNTHETIC Alpha', set: 'zzz', collector: '12' },
    ]);
  });
});

describe('printingArtFromCollection', () => {
  const wanted = [
    { name: 'SYNTHETIC Zed', set: 'zzz', collector: '6' },
    { name: 'SYNTHETIC Alpha', set: 'zzz', collector: '12' },
    { name: 'SYNTHETIC Beta', set: 'zzz', collector: '13' },
  ];

  test('matches the answer by set and number, front face first', () => {
    const dfc = {
      name: 'SYNTHETIC Alpha // SYNTHETIC Omega',
      set: 'zzz',
      collector_number: '12',
      card_faces: [
        { image_uris: { normal: 'https://cards.scryfall.io/normal/front.jpg' } },
        { image_uris: { normal: 'https://cards.scryfall.io/normal/back.jpg' } },
      ],
    };
    const answer = { data: [dfc, card('SYNTHETIC Zed', 'zzz', '6')] };
    expect(printingArtFromCollection(answer, wanted)).toEqual({
      'zzz/12': {
        name: 'SYNTHETIC Alpha',
        normal: 'https://cards.scryfall.io/normal/front.jpg',
        artCrop: null,
      },
      'zzz/6': {
        name: 'SYNTHETIC Zed',
        normal: 'https://cards.scryfall.io/normal/zzz-6.jpg',
        artCrop: 'https://cards.scryfall.io/art_crop/zzz-6.jpg',
      },
    });
  });

  test("refuses a printing of another card, and links off Scryfall's image host", () => {
    const answer = {
      data: [
        card('SYNTHETIC Other', 'zzz', '6'),
        card('SYNTHETIC Beta', 'zzz', '13', 'example.invalid'),
      ],
    };
    expect(printingArtFromCollection(answer, wanted)).toEqual({});
  });
});

describe('fetchPrintingArt', () => {
  test('asks by set and number in batches of 75 and survives a failed batch', async () => {
    const wanted = Array.from({ length: 80 }, (_, i) => ({
      name: `SYNTHETIC Card ${i}`,
      set: 'zzz',
      collector: String(i),
    }));
    const requests: QueueRequest[] = [];
    const queue = {
      async request(request: QueueRequest): Promise<QueueOutcome> {
        requests.push(request);
        if (requests.length === 2) {
          return {
            kind: 'failure',
            reason: 'network',
            message: 'offline',
            status: null,
            attempts: 1,
          };
        }
        const ids = (request.json as { identifiers: { set: string; collector_number: string }[] })
          .identifiers;
        return {
          kind: 'response',
          status: 200,
          ok: true,
          attempts: 1,
          json: {
            data: ids.map((id) =>
              card(`SYNTHETIC Card ${id.collector_number}`, id.set, id.collector_number),
            ),
          },
        };
      },
    };
    const result = await fetchPrintingArt(queue, wanted);
    expect(requests.map((r) => [r.method, r.url])).toEqual([
      ['POST', 'https://api.scryfall.com/cards/collection'],
      ['POST', 'https://api.scryfall.com/cards/collection'],
    ]);
    const first = (requests[0]?.json as { identifiers: unknown[] } | undefined)?.identifiers;
    expect(first).toHaveLength(75);
    expect(first?.[0]).toEqual({ set: 'zzz', collector_number: '0' });
    expect(Object.keys(result.art)).toHaveLength(75);
    expect(result.failedRequests).toBe(1);
  });
});
