// SYNTHETIC token definitions and Scryfall answers; no network or real card data.
import {
  fromSnapshotCard,
  importCard,
  parsePreconSnapshot,
  type RequestQueue,
  tokenSearchQuery as tokenQuery,
} from '@commander-arena/cards';
import { TOKEN_PRESETS, type TokenDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test, vi } from 'vitest';
import artifacts from '../src/precons/snapshots/artifacts.json';
import zombies from '../src/precons/snapshots/zombies.json';
import { parseCardArt } from '../src/ui/board/image-uris';
import {
  createTokenArtLookup,
  emblemSearchQuery,
  helperCardQuery,
  parseHelperSearch,
  parseRoleSearch,
  parseTokenSearch,
  tokenWantedText,
} from '../src/ui/board/token-art';

const dragon: TokenDefinition = {
  ...TOKEN_PRESETS.Treasure,
  name: 'Dragon',
  types: ['creature'],
  subtypes: ['Dragon'],
  colors: ['R', 'G'],
  power: 1,
  toughness: 1,
  oracleText: 'Flying, devour 2',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flying' } },
    { kind: 'keyword', keyword: { kind: 'devour', count: 2 } },
  ],
};
const images = {
  normal: 'https://cards.scryfall.io/normal/token.jpg',
  art_crop: 'https://cards.scryfall.io/art_crop/token.jpg',
};
const answer = { total_cards: 1, has_more: false, data: [{ image_uris: images }] };

describe('token search', () => {
  test('a real precon Zombie excludes enchantment and decayed variants', () => {
    const parsed = parsePreconSnapshot(zombies);
    if (!parsed.ok) throw new Error(parsed.error);
    const stored = parsed.snapshot.cards.find((card) => card.name === 'Moan of the Unhallowed');
    if (stored === undefined) throw new Error('Zombie maker missing from snapshot');
    const card = importCard(fromSnapshotCard(stored)).definition;
    const g = scenario().define(card).seat(0).hand(card.name).pool('CCBB').seat(1).build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    const zombie = g.view(0).battlefield.find((o) => o.name === 'Zombie')?.tokenDefinition;
    expect(zombie?.abilities).toEqual([]);
    expect(zombie?.oracleText).toBe('');
    expect(zombie && tokenQuery(zombie)).toBe(
      '!"Zombie" t:token layout:token t:/^token creature — Zombie$/ c=b pow=2 tou=2 -o:/./ game:paper unique:cards prefer:best',
    );
  });
  test("Sai's Thopter excludes double-faced token cards that duplicate its standalone image", () => {
    const parsed = parsePreconSnapshot(artifacts);
    if (!parsed.ok) throw new Error(parsed.error);
    const stored = parsed.snapshot.cards.find((card) => card.name === 'Sai, Master Thopterist');
    if (stored === undefined) throw new Error('Sai missing from artifacts snapshot');
    const card = importCard(fromSnapshotCard(stored)).definition;
    const g = scenario()
      .define(card)
      .seat(0)
      .battlefield(card.name)
      .hand('Sol Ring')
      .pool('C')
      .seat(1)
      .build();
    g.act(0).cast('Sol Ring', { pay: true });
    g.passAll();
    const thopter = g.view(0).battlefield.find((o) => o.name === 'Thopter')?.tokenDefinition;
    expect(thopter).toBeDefined();
    expect(thopter && tokenQuery(thopter)).toBe(
      '!"Thopter" t:token layout:token t:/^token artifact creature — Thopter$/ c=c pow=1 tou=1 o:"flying" game:paper unique:cards prefer:best',
    );
  });
  test('uses the exact name, types, exact colors, printed stats and ability words', () => {
    expect(tokenQuery(dragon)).toBe(
      '!"Dragon" t:token layout:token t:/^token creature — Dragon$/ c=rg pow=1 tou=1 o:"flying" o:"devour" game:paper unique:cards prefer:best',
    );
    expect(tokenQuery(TOKEN_PRESETS.Treasure)).toBe(
      '!"Treasure" t:token layout:token t:/^token artifact — Treasure$/ c=c game:paper unique:cards prefer:best',
    );
  });

  test('includes legendary and firebreathing; escapes names as query literals', () => {
    expect(
      tokenQuery({
        ...dragon,
        name: 'A "Dragon"',
        supertypes: ['legendary'],
        oracleText: '{R}: This token gets +1/+0 until end of turn.',
      }),
    ).toContain('!"A \\"Dragon\\"" t:token layout:token t:/^token legendary creature — Dragon$/');
    expect(tokenQuery({ ...dragon, oracleText: '+1/+0' })).toContain('o:"+1/+0"');
  });

  test('does not look up synthetic definitions or creature copies with a mana cost', () => {
    expect(tokenQuery({ ...dragon, name: 'SYNTHETIC Dragon' })).toBeNull();
    expect(tokenQuery({ ...dragon, manaCost: ['R'] })).toBeNull();
  });

  test('escapes subtype regex metacharacters and preserves abilities in textless definitions', () => {
    const query = tokenQuery({ ...dragon, subtypes: ['A/B', 'C.+'], oracleText: '' });
    expect(query).toContain('t:/^token creature — A\\/B C\\.\\+$/');
    expect(query).not.toContain('-o:/./');
    expect(tokenQuery({ ...dragon, subtypes: [], abilities: [], oracleText: '' })).toContain(
      't:/^token creature$/',
    );
    expect(tokenQuery({ ...dragon, abilities: [], oracleText: 'Some rules text.' })).not.toContain(
      '-o:/./',
    );
  });
});

describe('token answers', () => {
  test('uses only an unambiguous result and Scryfall HTTPS images', () => {
    expect(parseTokenSearch(answer)).toEqual(images);
    for (const bad of [
      null,
      {},
      { ...answer, total_cards: 0 },
      { ...answer, total_cards: 2 },
      { ...answer, has_more: true },
      { ...answer, data: [...answer.data, ...answer.data] },
      { ...answer, data: [{ image_uris: { normal: 'https://example.com/token.jpg' } }] },
      { ...answer, data: [{ image_uris: { normal: 'http://cards.scryfall.io/token.jpg' } }] },
    ]) {
      expect(parseTokenSearch(bad)).toBeNull();
    }
  });

  test('several cards that are one token with different art give the first image; different tokens give none', () => {
    // SYNTHETIC answers in the shape of Scryfall's: two printings of one token, kept as two cards.
    const pest = {
      name: 'Pest',
      type_line: 'Token Creature — Pest',
      oracle_text: 'When this creature dies, you gain 1 life.',
      power: '1',
      toughness: '1',
      colors: ['B', 'G'],
    };
    const other = { normal: 'https://cards.scryfall.io/normal/other.jpg' };
    const two = (second: object) => ({
      total_cards: 2,
      has_more: false,
      data: [
        { ...pest, image_uris: images },
        { ...pest, image_uris: other, ...second },
      ],
    });
    expect(parseTokenSearch(two({}))).toEqual(images);
    expect(parseTokenSearch(two({ oracle_text: '' }))).toBeNull();
    expect(parseTokenSearch(two({ power: '2' }))).toBeNull();
    expect(parseTokenSearch(two({ colors: ['B'] }))).toBeNull();
    expect(parseTokenSearch({ ...two({}), has_more: true })).toBeNull();
  });

  test('two different tokens of one name: the rules text of the token asked for picks its card', () => {
    // SYNTHETIC answer in the shape of Scryfall's for the two Pests: Scryfall writes "this creature".
    const base = { name: 'Pest', type_line: 'Token Creature — Pest', power: '1', toughness: '1' };
    const attacks = { normal: 'https://cards.scryfall.io/normal/attacks.jpg' };
    const dies = { normal: 'https://cards.scryfall.io/normal/dies.jpg' };
    const both = {
      total_cards: 2,
      has_more: false,
      data: [
        {
          ...base,
          oracle_text: 'Whenever this creature attacks, you gain 1 life.',
          image_uris: attacks,
        },
        { ...base, oracle_text: 'When this creature dies, you gain 1 life.', image_uris: dies },
      ],
    };
    expect(parseTokenSearch(both, 'When this token dies, you gain 1 life.')).toEqual(dies);
    expect(parseTokenSearch(both, 'Whenever this token attacks, you gain 1 life.')).toEqual(
      attacks,
    );
    // No card says it, or nothing to compare with: still ambiguous.
    expect(parseTokenSearch(both, 'Flying')).toBeNull();
    expect(parseTokenSearch(both)).toBeNull();
  });

  test('shares an in-flight lookup and all image sizes across token instances', async () => {
    const request = vi.fn<RequestQueue['request']>().mockResolvedValue({
      kind: 'response',
      status: 200,
      ok: true,
      json: answer,
      attempts: 1,
    });
    const lookup = createTokenArtLookup({ request });
    const query = tokenQuery(dragon) as string;
    const [a, b] = await Promise.all([lookup(query), lookup(query)]);
    expect(a).toEqual(images);
    expect(b).toEqual(a);
    await lookup(query);
    expect(request).toHaveBeenCalledTimes(1);
    const url = new URL(request.mock.calls[0]?.[0].url ?? '');
    expect(url.searchParams.get('q')).toBe(query);
  });

  test('remembers a definitive miss, retries a failure later and never rejects', async () => {
    let clock = 0;
    const miss = vi
      .fn<RequestQueue['request']>()
      .mockResolvedValue({ kind: 'response', status: 404, ok: false, json: {}, attempts: 1 });
    const missed = createTokenArtLookup({ request: miss }, () => clock);
    expect(await missed('unmatched')).toBeNull();
    clock += 10 * 60_000;
    expect(await missed('unmatched')).toBeNull();
    expect(miss).toHaveBeenCalledTimes(1);

    // Offline, rate-limited or a server error says nothing about the token: it is asked again once the wait is over,
    // not for the rest of the session (a token whose first lookup failed kept its blank frame).
    const request = vi
      .fn<RequestQueue['request']>()
      .mockResolvedValueOnce({
        kind: 'failure',
        reason: 'rate-limited',
        message: 'slow down',
        status: 429,
        attempts: 1,
      })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ kind: 'response', status: 200, ok: true, json: answer, attempts: 1 });
    clock = 0;
    const lookup = createTokenArtLookup({ request }, () => clock);
    expect(await lookup('q')).toBeNull();
    expect(await lookup('q')).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    clock += 60_000;
    expect(await lookup('q')).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
    clock += 60_000;
    expect(await lookup('q')).toEqual(images);
    expect(await lookup('q')).toEqual(images);
    expect(request).toHaveBeenCalledTimes(3);
  });
});

describe('a token whose rules text is only keywords', () => {
  // SYNTHETIC answers in the shape of Scryfall's for the two white 4/4 flying Angels: one with vigilance, one without.
  const angel = { name: 'Angel', type_line: 'Token Creature — Angel', power: '4', toughness: '4' };
  const plain = { normal: 'https://cards.scryfall.io/normal/angel-flying.jpg' };
  const vigil = { normal: 'https://cards.scryfall.io/normal/angel-vigilance.jpg' };
  const both = {
    total_cards: 2,
    has_more: false,
    data: [
      { ...angel, oracle_text: 'Flying, vigilance', colors: ['W'], image_uris: vigil },
      { ...angel, oracle_text: 'Flying', colors: ['W'], image_uris: plain },
    ],
  };
  const flier: TokenDefinition = {
    ...dragon,
    name: 'Angel',
    subtypes: ['Angel'],
    colors: ['W'],
    power: 4,
    toughness: 4,
    oracleText: '',
    abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
  };
  const guard: TokenDefinition = {
    ...flier,
    abilities: [
      { kind: 'keyword', keyword: { kind: 'vigilance' } },
      { kind: 'keyword', keyword: { kind: 'flying' } },
    ],
  };

  test('the keywords stand for the text, so each token finds its own card', () => {
    expect(tokenWantedText(flier)).toBe('Flying');
    expect(parseTokenSearch(both, tokenWantedText(flier))).toEqual(plain);
    // The order Scryfall prints them in does not matter.
    expect(parseTokenSearch(both, tokenWantedText(guard))).toEqual(vigil);
  });

  test('a token with real rules text keeps it, and one with neither asks for no text', () => {
    expect(tokenWantedText(dragon)).toBe('Flying, devour 2');
    expect(tokenWantedText({ ...flier, abilities: [] })).toBeUndefined();
  });
});

describe('double-faced token cards and emblems', () => {
  test('a card with no image of its own is drawn with its front face', () => {
    // SYNTHETIC answer in the shape of Scryfall's for "The Ring // The Ring Tempts You".
    const front = { normal: 'https://cards.scryfall.io/normal/front.jpg' };
    const back = { normal: 'https://cards.scryfall.io/normal/back.jpg' };
    const card = { card_faces: [{ image_uris: front }, { image_uris: back }] };
    expect(parseCardArt(card)).toEqual(front);
    expect(parseCardArt({ ...card, image_uris: images })).toEqual(images);
    expect(
      parseCardArt({ card_faces: [{ image_uris: { normal: 'http://example.com/x.jpg' } }] }),
    ).toBeNull();
  });

  test('an emblem is searched by its name; the generic "Emblem" of an effect has no card', () => {
    expect(emblemSearchQuery('The Ring')).toBe('!"The Ring" t:emblem game:paper');
    expect(emblemSearchQuery('Emblem')).toBeNull();
    expect(emblemSearchQuery('')).toBeNull();
  });

  test("an effect's emblem is asked for by what made it: Scryfall names emblem cards '<card> Emblem' (issue 783)", () => {
    expect(emblemSearchQuery('Emblem', 'Elspeth, Knight-Errant')).toBe(
      '!"Elspeth, Knight-Errant Emblem" t:emblem game:paper',
    );
    expect(emblemSearchQuery('Emblem', '')).toBeNull();
    // A named emblem keeps its own name.
    expect(emblemSearchQuery('The Ring', 'Call of the Ring')).toBe(
      '!"The Ring" t:emblem game:paper',
    );
  });

  test("a player's counters are drawn from Scryfall's helper cards, found by exact name among the extras (issue 783)", () => {
    expect(helperCardQuery('Poison Counter')).toBe(
      '!"Poison Counter" game:paper include:extras (t:card or t:dungeon) -layout:art_series',
    );
  });

  test('a helper card is found by its own name first, else by the face of that name (issue 783)', () => {
    // SYNTHETIC answers in the shape of Scryfall's: image addresses are made up.
    const img = (id: string) => ({ normal: `https://cards.scryfall.io/normal/${id}.jpg` });
    const both = {
      has_more: false,
      data: [
        { name: "City's Blessing", image_uris: img('a') },
        {
          name: "City's Blessing // Elemental",
          card_faces: [
            { name: "City's Blessing", image_uris: img('b') },
            { name: 'Elemental', image_uris: img('c') },
          ],
        },
      ],
    };
    expect(parseHelperSearch(both, "City's Blessing")?.normal).toContain('/a.jpg');
    const dfc = {
      has_more: false,
      data: [
        {
          name: 'Undercity // The Initiative',
          card_faces: [
            { name: 'Undercity', image_uris: img('u') },
            { name: 'The Initiative', image_uris: img('i') },
          ],
        },
      ],
    };
    expect(parseHelperSearch(dfc, 'The Initiative')?.normal).toContain('/i.jpg');
    expect(parseHelperSearch(dfc, 'Undercity')?.normal).toContain('/u.jpg');
    expect(parseHelperSearch(dfc, 'Day')).toBeNull();
    expect(parseHelperSearch({ has_more: true, data: [] }, 'Day')).toBeNull();
  });
});

describe('Roles: halves of flip cards (issue 783)', () => {
  const virtuous = TOKEN_PRESETS['Virtuous Role'];
  const royal = TOKEN_PRESETS['Royal Role'];
  // SYNTHETIC answers in the shape of Scryfall's flip token cards: one picture for the card, two named halves.
  const flip = (set: string, number: string, upper: TokenDefinition, lower: TokenDefinition) => ({
    layout: 'flip',
    set,
    collector_number: number,
    image_uris: {
      normal: `https://cards.scryfall.io/normal/${set}-${number}.jpg`,
    },
    card_faces: [upper, lower].map((t) => ({
      name: t.name.replace(/ Role$/, ''),
      oracle_text: t.oracleText,
    })),
  });
  const monster = TOKEN_PRESETS['Monster Role'];
  const answer = (...data: unknown[]) => ({ total_cards: data.length, has_more: false, data });

  test('a Role is searched among flip cards by its half, without the word Role', () => {
    expect(tokenQuery(virtuous)).toBe(
      't:token t:role layout:flip name:"Virtuous" game:paper unique:prints',
    );
    expect(tokenQuery(TOKEN_PRESETS.Treasure)).toContain('layout:token');
  });

  test('a Role found only as a lower half is drawn turned, from the card the owner chose', () => {
    const art = parseRoleSearch(
      answer(flip('twoc', '1', monster, virtuous), flip('twoc', '2', royal, virtuous)),
      'Virtuous',
      virtuous.oracleText,
    );
    expect(art).toEqual({ normal: 'https://cards.scryfall.io/normal/twoc-2.jpg', turned: true });
  });

  test('an upper half comes first and is drawn as it is', () => {
    const art = parseRoleSearch(
      answer(flip('twoc', '1', monster, virtuous), flip('twoe', '15', royal, monster)),
      'Royal',
      royal.oracleText,
    );
    expect(art).toEqual({ normal: 'https://cards.scryfall.io/normal/twoe-15.jpg' });
  });

  test('a half with another rules text, an incomplete answer or no flip card gives no picture', () => {
    const card = flip('twoc', '2', royal, virtuous);
    expect(parseRoleSearch(answer(card), 'Virtuous', 'Enchant creature')).toBeNull();
    expect(parseRoleSearch({ ...answer(card), has_more: true }, 'Virtuous')).toBeNull();
    expect(parseRoleSearch(answer({ ...card, layout: 'token' }), 'Virtuous')).toBeNull();
  });
});
