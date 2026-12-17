// "If a nontoken creature would die, exile that card with a blood counter on it instead. As long as an exiled creature card with a blood counter on it has flying, ~ has flying. The same is
// true for first strike, ..." (Faceless Menace deck, issue 202; CR 614.1a, 700.4, 122.1, 613.1f, 702.16): the `wouldDie` replacement with a `counter`, and the static `grantKeywordsOfCards`
// of the cards in exile that carry a counter of that kind. Cards are defined here, with no name of a real card. Tables of three and four seats: whoever's creature dies, whoever's graveyard
// would have been its place, every exiled card with the counter counts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  type CardDefinition,
  isFeatureSupported,
  type Keyword,
  type ObjectId,
  validateCard,
} from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const kw = (keyword: Keyword): Ability => ({ kind: 'keyword', keyword });

function creature(
  name: string,
  abilities: readonly Ability[],
  extra: Partial<Parameters<typeof singleFace>[0]> = {},
): CardDefinition {
  return singleFace({
    name,
    manaCost: ['2'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText: 'Test.',
    abilities,
    ...extra,
  });
}

const LISTED: readonly Keyword['kind'][] = [
  'flying',
  'firstStrike',
  'doubleStrike',
  'deathtouch',
  'haste',
  'hexproof',
  'indestructible',
  'lifelink',
  'menace',
  'protection',
  'reach',
  'trample',
  'vigilance',
];

const REAPER = creature(
  'SYNTHETIC Blood Reaper',
  [
    {
      kind: 'replacement',
      replacement: {
        kind: 'wouldDie',
        what: { types: ['creature'], token: false },
        instead: 'exile',
        counter: 'blood',
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeywordsOfCards',
        subject: { kind: 'this' },
        from: { types: ['creature'] },
        cards: 'exiledWithCounter',
        counter: 'blood',
        keywords: LISTED,
      },
    },
  ],
  { power: 5, toughness: 4 },
);
// "If a creature would die, exile it instead.": another replacement of the same death, without the counter.
const QUIET: CardDefinition = singleFace({
  name: 'SYNTHETIC Quiet Veil',
  manaCost: ['1', 'B'],
  types: ['enchantment'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'If a creature would die, exile it instead.',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'wouldDie', what: { types: ['creature'] }, instead: 'exile' },
    },
  ],
});

const FLYER = creature('SYNTHETIC Flyer', [kw({ kind: 'flying' })]);
const TRIPLE = creature('SYNTHETIC Triple', [
  kw({ kind: 'menace' }),
  kw({ kind: 'reach' }),
  kw({ kind: 'vigilance' }),
]);
const RED_WARD = creature('SYNTHETIC Red Ward', [
  kw({ kind: 'protection', from: 'color', colors: ['R'] }),
]);
const BLUE_WARD = creature('SYNTHETIC Blue Ward', [
  kw({ kind: 'protection', from: 'color', colors: ['U'] }),
]);
const GUARD = creature('SYNTHETIC Guard', [kw({ kind: 'defender' })]);
// "As long as you control a Forest, ~ has haste": the card's own static ability gives itself the keyword, so it has none as printed (ruling).
const BRAWLER = creature('SYNTHETIC Brawler', [
  {
    kind: 'static',
    static: { kind: 'grantKeyword', subject: { kind: 'this' }, keyword: { kind: 'haste' } },
    condition: { kind: 'controlsAtLeast', filter: { subtypes: ['Forest'] }, count: 1 },
  },
]);
const RED_WARD_TOO = creature('SYNTHETIC Other Red Ward', [
  kw({ kind: 'protection', from: 'color', colors: ['R'] }),
]);

const WRATH = 'SYNTHETIC Wrath';
const MURDER = 'Murder';
const RAISE = 'SYNTHETIC Raise Zombie';
const RETRIEVER = 'SYNTHETIC Exile Retriever';
const SKIFF = 'SYNTHETIC Scout Skiff'; // artifact Vehicle 2/2 flying, Crew 1

const ALL = [REAPER, QUIET, FLYER, TRIPLE, RED_WARD, RED_WARD_TOO, BLUE_WARD, GUARD, BRAWLER];

function table(seats: 2 | 3 | 4) {
  let b = scenario({ seats });
  for (const card of ALL) b = b.define(card);
  return b;
}

const keywordsOf = (g: ScenarioGame, id: ObjectId): string[] => {
  const obj = g.state.objects[id];
  if (obj === undefined) throw new Error(`no object ${id}`);
  return derive(g.state, obj)
    .abilities.flatMap((a) => (a.kind === 'keyword' ? [JSON.stringify(a.keyword)] : []))
    .sort();
};
const json = (...keywords: Keyword[]) => keywords.map((k) => JSON.stringify(k)).sort();

const settle = (g: ScenarioGame): void => {
  for (let i = 0; i < 40 && g.state.stack.length > 0; i += 1) g.pass();
};

/** The cards of that name in exile, as game objects. */
const exiled = (g: ScenarioGame, name: string) => g.find({ name, zone: 'exile' });

/** Every object in exile that has a blood counter. */
const bloody = (g: ScenarioGame) =>
  Object.values(g.state.objects).filter((o) => o?.zone === 'exile' && (o.counters.blood ?? 0) > 0);

const kill = (g: ScenarioGame, name: string, zone: 'battlefield' = 'battlefield'): void => {
  g.act(0).cast({ name: MURDER, zone: 'hand', nth: 0 }, { targets: [{ name, zone }], pay: true });
  settle(g);
};

/**
 * A table where seat 0 has a Reaper, Swamps and a Murder for each card killed, and each of `victims` ([seat, name]) is on its owner's battlefield; every victim is then killed, so it is
 * exiled with a blood counter as the Reaper's replacement says (the cards in exile with a counter are made the way a game makes them).
 */
function afterDeaths(
  seats: 2 | 3 | 4,
  victims: readonly (readonly [number, string])[],
): ScenarioGame {
  let t = table(seats)
    .seat(0)
    .battlefield(REAPER.name, 'Forest')
    .battlefield('Swamp', { count: 3 * victims.length + 3 })
    .hand(MURDER, { count: victims.length });
  for (const [seat, name] of victims) t = t.seat(seat).battlefield(name);
  const g = t.at('precombatMain', { active: 0, turn: 3 }).build();
  for (const [, name] of victims) kill(g, name);
  return g;
}

describe('the feature is known and supported', () => {
  test('wouldDie with a counter and the cards exiled with a counter', () => {
    expect(isFeatureSupported('static:grantKeywordsOfCards')).toBe(true);
    expect(isFeatureSupported('replacement:wouldDie')).toBe(true);
  });
});

describe('validation', () => {
  const issues = (card: CardDefinition) => validateCard(card).map((i) => `${i.path}: ${i.message}`);
  const withStatic = (patch: Record<string, unknown>) =>
    creature('SYNTHETIC Bad', [
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordsOfCards',
          subject: { kind: 'this' },
          from: { types: ['creature'] },
          cards: 'exiledWithCounter',
          counter: 'blood',
          keywords: ['flying'],
          ...patch,
        } as never,
      },
    ]);
  const withDie = (patch: Record<string, unknown>) =>
    creature('SYNTHETIC Bad Die', [
      {
        kind: 'replacement',
        replacement: {
          kind: 'wouldDie',
          what: { types: ['creature'] },
          instead: 'exile',
          counter: 'blood',
          ...patch,
        } as never,
      },
    ]);

  test('the cards in the fixtures are valid', () => {
    expect(issues(REAPER)).toEqual([]);
    expect(issues(withStatic({}))).toEqual([]);
    expect(issues(withDie({}))).toEqual([]);
  });

  test.each([
    ['no counter', { counter: undefined }, 'names the counter'],
    ['an empty counter', { counter: '' }, 'names the counter'],
    ['a counter with graveyard cards', { cards: 'allGraveyards' }, 'only with exiledWithCounter'],
    ['a counter with delved cards', { cards: 'delved' }, 'only with exiledWithCounter'],
    ['a zone on the filter', { from: { types: ['creature'], zone: 'exile' } }, 'no zone'],
  ])('refuses %s (grantKeywordsOfCards)', (_why, patch, message) => {
    expect(issues(withStatic(patch)).join('\n')).toContain(message);
  });

  test.each([
    ['an empty counter name', { counter: '' }, 'counter must be'],
    ['a number as the counter', { counter: 3 }, 'counter must be'],
  ])('refuses %s (wouldDie)', (_why, patch, message) => {
    expect(issues(withDie(patch)).join('\n')).toContain(message);
  });
});

describe('a nontoken creature that would die is exiled with a blood counter (CR 614.1a, 700.4, 122.1)', () => {
  test('any creature of any controller: the card is exiled with one blood counter and never dies (3 seats)', () => {
    const g = table(3)
      .seat(0)
      .battlefield(REAPER.name)
      .battlefield('Plains', { count: 4 })
      .hand(WRATH)
      .seat(1)
      .battlefield(FLYER.name)
      .seat(2)
      .battlefield(TRIPLE.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WRATH, { pay: true });
    settle(g);
    // Creatures that die together with the Reaper are replaced as well (CR 614.12).
    for (const name of [FLYER.name, TRIPLE.name, REAPER.name]) {
      const cards = exiled(g, name);
      expect(cards, name).toHaveLength(1);
      expect(cards[0]?.counters.blood).toBe(1);
      g.expect.noObject(name, { zone: 'graveyard' });
    }
    expect(g.events.some((e) => e.kind === 'died')).toBe(false);
    g.expect.invariants();
  });

  test('a token that dies is not exiled with a counter: it just dies and ceases to exist', () => {
    const g = table(2)
      .seat(0)
      .battlefield(REAPER.name)
      .battlefield('Swamp', { count: 6 })
      .hand(RAISE, MURDER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RAISE, { pay: true });
    settle(g);
    const token = g.find({ name: 'Zombie', zone: 'battlefield' })[0];
    expect(token).toBeDefined();
    g.act(0).cast(MURDER, { targets: [token?.id ?? ''], pay: true });
    settle(g);
    expect(g.find({ name: 'Zombie' })).toHaveLength(0);
    expect(bloody(g)).toEqual([]);
  });

  test('an artifact Vehicle that is a creature as it dies is exiled with a counter, as a card that is no creature card', () => {
    const g = table(2)
      .seat(0)
      .battlefield(REAPER.name)
      .battlefield(SKIFF, 'Grizzly Bears')
      .battlefield('Swamp', { count: 3 })
      .hand(MURDER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(SKIFF);
    g.act(0).choosePermanents('Grizzly Bears');
    settle(g);
    kill(g, SKIFF);
    expect(exiled(g, SKIFF)[0]?.counters.blood).toBe(1);
    // "although Rayami won't gain any of its abilities": it is no creature card in exile.
    expect(keywordsOf(g, g.id({ name: REAPER.name, zone: 'battlefield' }))).toEqual([]);
  });

  test('a creature that is not replaced dies as usual: no Reaper, no counter', () => {
    const g = table(2)
      .seat(0)
      .battlefield('Swamp', { count: 3 })
      .hand(MURDER)
      .seat(1)
      .battlefield(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    kill(g, FLYER.name);
    g.expect.zone(FLYER.name, 'graveyard', { seat: 1 });
    expect(bloody(g)).toEqual([]);
  });

  test('when another replacement exiles the creature, it has no counter (the Reaper is the older permanent here, so its own replacement applies; the veil does not)', () => {
    const g = table(2)
      .seat(0)
      .battlefield(REAPER.name)
      .battlefield(QUIET.name)
      .battlefield('Swamp', { count: 3 })
      .hand(MURDER)
      .seat(1)
      .battlefield(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    kill(g, FLYER.name);
    // Each death is replaced once (CR 614.5): the creature is in exile and the counter is there only when the Reaper's replacement was the one applied.
    expect(exiled(g, FLYER.name)).toHaveLength(1);
    g.expect.noObject(FLYER.name, { zone: 'graveyard' });
    const veilFirst = table(2)
      .seat(0)
      .battlefield(QUIET.name)
      .battlefield(REAPER.name)
      .battlefield('Swamp', { count: 3 })
      .hand(MURDER)
      .seat(1)
      .battlefield(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    kill(veilFirst, FLYER.name);
    expect(exiled(veilFirst, FLYER.name)).toHaveLength(1);
    // Exactly one of the two orders puts a counter on the card: the replacement of the older permanent is the one used.
    const counts = [exiled(g, FLYER.name)[0], exiled(veilFirst, FLYER.name)[0]].map(
      (o) => o?.counters.blood ?? 0,
    );
    expect(counts.sort()).toEqual([0, 1]);
  });
});

describe('the keywords of the exiled creature cards with a blood counter (CR 613.1f)', () => {
  const reaperId = (g: ScenarioGame) => g.id({ name: REAPER.name, zone: 'battlefield', seat: 0 });

  test('every exiled card with a blood counter counts, whoever owns it (4 seats); the variants are the ones the cards have', () => {
    const g = afterDeaths(4, [
      [1, FLYER.name],
      [2, TRIPLE.name],
      [3, RED_WARD.name],
      [1, BLUE_WARD.name],
    ]);
    expect(keywordsOf(g, reaperId(g))).toEqual(
      json(
        { kind: 'flying' },
        { kind: 'menace' },
        { kind: 'reach' },
        { kind: 'vigilance' },
        { kind: 'protection', from: 'color', colors: ['R'] },
        { kind: 'protection', from: 'color', colors: ['U'] },
      ),
    );
    g.expect.invariants();
  });

  test('only the listed keywords, only a printed keyword ability, only a blood counter', () => {
    const g = afterDeaths(3, [
      [1, GUARD.name],
      [2, BRAWLER.name],
    ]);
    // defender is not in the list; the Brawler gives itself haste only while a Forest is controlled (ruling): it has no keyword as printed, not even in exile.
    expect(bloody(g)).toHaveLength(2);
    expect(keywordsOf(g, reaperId(g))).toEqual([]);
  });

  test('a creature card exiled with no counter, a card in a hand or a graveyard, and a creature on the battlefield do not count', () => {
    const g = table(3)
      .seat(0)
      .battlefield(REAPER.name)
      .graveyard(FLYER.name)
      .hand(TRIPLE.name)
      .seat(1)
      .exile(RED_WARD.name)
      .battlefield(BLUE_WARD.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, reaperId(g))).toEqual([]);
  });

  test('one variant found on several cards is one ability', () => {
    const g = afterDeaths(2, [
      [1, RED_WARD.name],
      [1, RED_WARD_TOO.name],
      [1, BLUE_WARD.name],
    ]);
    expect(keywordsOf(g, reaperId(g))).toEqual(
      json(
        { kind: 'protection', from: 'color', colors: ['R'] },
        { kind: 'protection', from: 'color', colors: ['U'] },
      ),
    );
  });

  test('a card that leaves exile takes its keyword with it', () => {
    const g = afterDeaths(2, [[1, FLYER.name]]);
    expect(keywordsOf(g, reaperId(g))).toEqual(json({ kind: 'flying' }));
    const back = table(2)
      .seat(0)
      .battlefield(REAPER.name)
      .battlefield('Swamp', { count: 6 })
      .hand(MURDER, RETRIEVER)
      .battlefield('Island', { count: 1 })
      .seat(1)
      .battlefield(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    kill(back, FLYER.name);
    expect(keywordsOf(back, back.id({ name: REAPER.name, zone: 'battlefield' }))).toEqual(
      json({ kind: 'flying' }),
    );
    back.act(0).cast(RETRIEVER, { targets: [{ name: FLYER.name, zone: 'exile' }], pay: true });
    settle(back);
    back.expect.zone(FLYER.name, 'hand', { seat: 1 });
    expect(keywordsOf(back, back.id({ name: REAPER.name, zone: 'battlefield' }))).toEqual([]);
  });

  test('a Reaper that left the battlefield gives its exiled cards to the next one that comes: they stay in exile with their counters', () => {
    const g = table(3)
      .seat(0)
      .battlefield(REAPER.name)
      .battlefield('Plains', { count: 4 })
      .hand(WRATH)
      .seat(1)
      .battlefield(FLYER.name)
      .seat(2)
      .battlefield(REAPER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WRATH, { pay: true });
    settle(g);
    expect(exiled(g, REAPER.name)).toHaveLength(2);
    expect(exiled(g, FLYER.name)[0]?.counters.blood).toBe(1);
    // Both Reapers are cards in exile with a counter, and printed keywords only: neither has any.
    expect(bloody(g)).toHaveLength(3);
  });
});
