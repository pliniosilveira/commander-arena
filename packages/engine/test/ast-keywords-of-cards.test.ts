// The static `grantKeywordsOfCards` (Cairn Wanderer, Soulflayer; CR 613.1f, 404.1, 702.66a, 607.2a, 702.14e, 702.16): a permanent has the keywords of the creature cards in the graveyards, or of
// the creature cards it exiled with its Delve ability as it was cast. Cards are defined here, with no name of a real card. Every graveyard of a table of three or four seats counts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  type CardDefinition,
  isFeatureSupported,
  isKnownFeature,
  type Keyword,
  type ObjectId,
  validateCard,
} from '../src/index';
import { derive } from '../src/rules/derive';
import { moveObject } from '../src/rules/zones';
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

const GRAVEYARD_KEYWORDS: readonly Keyword['kind'][] = [
  'flying',
  'haste',
  'landwalk',
  'protection',
  'reach',
];

const WANDERER = creature('SYNTHETIC Wanderer', [
  {
    kind: 'static',
    static: {
      kind: 'grantKeywordsOfCards',
      subject: { kind: 'this' },
      from: { types: ['creature'] },
      cards: 'allGraveyards',
      keywords: GRAVEYARD_KEYWORDS,
    },
  },
]);

const DELVER = creature(
  'SYNTHETIC Delver',
  [
    kw({ kind: 'delve' }),
    {
      kind: 'static',
      static: {
        kind: 'grantKeywordsOfCards',
        subject: { kind: 'this' },
        from: { types: ['creature'] },
        cards: 'delved',
        keywords: ['flying', 'haste', 'landwalk', 'protection', 'reach', 'trample'],
      },
    },
  ],
  { manaCost: ['4', 'B'], colors: ['B'], colorIdentity: ['B'] },
);

const FLYER = creature('SYNTHETIC Flyer', [kw({ kind: 'flying' })]);
const SWAMPER = creature('SYNTHETIC Swamper', [kw({ kind: 'landwalk', landType: 'Swamp' })]);
const SWAMPER_TOO = creature('SYNTHETIC Other Swamper', [
  kw({ kind: 'landwalk', landType: 'Swamp' }),
]);
const FORESTER = creature('SYNTHETIC Forester', [kw({ kind: 'landwalk', landType: 'Forest' })]);
const RED_WARD = creature('SYNTHETIC Red Ward', [
  kw({ kind: 'protection', from: 'color', colors: ['R'] }),
]);
const BLUE_WARD = creature('SYNTHETIC Blue Ward', [
  kw({ kind: 'protection', from: 'color', colors: ['U'] }),
]);
// "As this creature enters, choose a color. It has protection from the chosen color.": a protection that means something else on another permanent.
const CHOSEN_WARD = creature('SYNTHETIC Chosen Ward', [
  { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'color' } },
  kw({ kind: 'protection', from: 'chosenColor' }),
]);
const GUARD = creature('SYNTHETIC Guard', [kw({ kind: 'defender' })]);
const TRAMPLER = creature('SYNTHETIC Trampler', [kw({ kind: 'trample' })]);
// "As long as you control a Forest, ~ has haste": the card's own static ability gives itself the keyword, which is not a keyword it has (ruling 2014-11-24, Battle Brawler).
const BRAWLER = creature('SYNTHETIC Brawler', [
  {
    kind: 'static',
    static: { kind: 'grantKeyword', subject: { kind: 'this' }, keyword: { kind: 'haste' } },
    condition: { kind: 'controlsAtLeast', filter: { subtypes: ['Forest'] }, count: 1 },
  },
]);
// A noncreature card with flying printed on it is not a creature card.
const RELIC = singleFace({
  name: 'SYNTHETIC Winged Relic',
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Flying',
  abilities: [kw({ kind: 'flying' })],
});

const ALL = [
  WANDERER,
  DELVER,
  FLYER,
  SWAMPER,
  SWAMPER_TOO,
  FORESTER,
  RED_WARD,
  BLUE_WARD,
  CHOSEN_WARD,
  GUARD,
  TRAMPLER,
  BRAWLER,
  RELIC,
];

function table(seats: 2 | 3 | 4) {
  let b = scenario({ seats });
  for (const card of ALL) b = b.define(card);
  return b;
}

/** The keyword abilities the permanent has now, as JSON of each keyword, sorted. */
function keywordsOf(g: ScenarioGame, id: ObjectId): string[] {
  const obj = g.state.objects[id];
  if (obj === undefined) throw new Error(`no object ${id}`);
  return derive(g.state, obj)
    .abilities.flatMap((a) => (a.kind === 'keyword' ? [JSON.stringify(a.keyword)] : []))
    .sort();
}

const json = (...keywords: Keyword[]) => keywords.map((k) => JSON.stringify(k)).sort();

const issues = (card: CardDefinition) => validateCard(card).map((i) => `${i.path}: ${i.message}`);

describe('the feature is known and supported', () => {
  test('static:grantKeywordsOfCards', () => {
    expect(isKnownFeature('static:grantKeywordsOfCards')).toBe(true);
    expect(isFeatureSupported('static:grantKeywordsOfCards')).toBe(true);
  });
});

describe('validation', () => {
  const withStatic = (patch: Record<string, unknown>) =>
    creature('SYNTHETIC Bad', [
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordsOfCards',
          subject: { kind: 'this' },
          from: { types: ['creature'] },
          cards: 'allGraveyards',
          keywords: ['flying'],
          ...patch,
        } as never,
      },
    ]);

  test('the cards in the fixtures are valid', () => {
    expect(issues(WANDERER)).toEqual([]);
    expect(issues(DELVER)).toEqual([]);
  });

  test.each([
    ['an empty list', { keywords: [] }, 'non-empty list of keyword kinds'],
    ['a keyword the engine cannot grant', { keywords: ['flash'] }, 'can grant, or protection'],
    ['a keyword named twice', { keywords: ['flying', 'flying'] }, 'named twice'],
    [
      'another set of cards',
      { cards: 'exile' },
      '"allGraveyards", "delved" or "exiledWithCounter"',
    ],
    ['a zone on the filter', { from: { types: ['creature'], zone: 'graveyard' } }, 'no zone'],
    ['a group as the subject', { subject: { kind: 'attached' } }, 'itself'],
  ])('refuses %s', (_why, patch, message) => {
    expect(issues(withStatic(patch)).join('\n')).toContain(message);
  });
});

describe('the creature cards of every graveyard (CR 613.1f, 404.1)', () => {
  test('a table of four: the graveyards of every seat count, the variants are those the cards have', () => {
    const g = table(4)
      .seat(0)
      .battlefield(WANDERER.name)
      .graveyard(RED_WARD.name)
      .seat(1)
      .graveyard(SWAMPER.name)
      .seat(2)
      .graveyard(FLYER.name)
      .seat(3)
      .graveyard(FORESTER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = g.id({ name: WANDERER.name, zone: 'battlefield', seat: 0 });
    expect(keywordsOf(g, id)).toEqual(
      json(
        { kind: 'flying' },
        { kind: 'landwalk', landType: 'Swamp' },
        { kind: 'landwalk', landType: 'Forest' },
        { kind: 'protection', from: 'color', colors: ['R'] },
      ),
    );
    g.expect.invariants();
  });

  test('the owner of the permanent is not special: it sees the other graveyards as well', () => {
    const g = table(3)
      .seat(0)
      .graveyard(FLYER.name)
      .seat(2)
      .battlefield(WANDERER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, g.id({ name: WANDERER.name, zone: 'battlefield', seat: 2 }))).toEqual(
      json({ kind: 'flying' }),
    );
  });

  test('one variant found on several cards is one ability, two variants are two', () => {
    const g = table(2)
      .seat(0)
      .battlefield(WANDERER.name)
      .graveyard(SWAMPER.name, SWAMPER_TOO.name, RED_WARD.name, BLUE_WARD.name)
      .seat(1)
      .graveyard(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, g.id({ name: WANDERER.name, zone: 'battlefield', seat: 0 }))).toEqual(
      json(
        { kind: 'flying' },
        { kind: 'landwalk', landType: 'Swamp' },
        { kind: 'protection', from: 'color', colors: ['R'] },
        { kind: 'protection', from: 'color', colors: ['U'] },
      ),
    );
  });

  test('only the listed keywords, and only the cards that print them as keyword abilities', () => {
    const g = table(3)
      .seat(0)
      .battlefield(WANDERER.name, 'Forest')
      // defender and trample are not in the list; Brawler gives itself haste only while a Forest is controlled (ruling 2014-11-24); a relic is not a creature card;
      // a creature card on the battlefield or in a hand does not count.
      .graveyard(GUARD.name, TRAMPLER.name, BRAWLER.name, RELIC.name, CHOSEN_WARD.name)
      .hand(FLYER.name)
      .seat(1)
      .battlefield(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, g.id({ name: WANDERER.name, zone: 'battlefield', seat: 0 }))).toEqual([]);
    // The Brawler itself, as a card in a graveyard or on the battlefield, is not what the Wanderer reads.
    g.expect.invariants();
  });

  test('a card that leaves the graveyard takes its keyword with it, and one that arrives brings it', () => {
    const g = table(2)
      .seat(0)
      .battlefield(WANDERER.name)
      .graveyard(FLYER.name)
      .seat(1)
      .library(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = g.id({ name: WANDERER.name, zone: 'battlefield', seat: 0 });
    expect(keywordsOf(g, id)).toEqual(json({ kind: 'flying' }));
    const card = g.id({ name: FLYER.name, zone: 'graveyard', seat: 0 });
    const exiled = moveObject(g.state, { object: card, to: 'exile' });
    if (exiled.kind !== 'done') throw new Error('not moved');
    expect(keywordsOf({ ...g, state: exiled.state }, id)).toEqual([]);
    const other = g.id({ name: FLYER.name, zone: 'library', seat: 1 });
    const milled = moveObject(exiled.state, { object: other, to: 'graveyard' });
    if (milled.kind !== 'done') throw new Error('not moved');
    expect(keywordsOf({ ...g, state: milled.state }, id)).toEqual(json({ kind: 'flying' }));
  });

  test('with no creature card in a graveyard it has nothing of its own', () => {
    const g = table(2)
      .seat(0)
      .battlefield(WANDERER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, g.id({ name: WANDERER.name, zone: 'battlefield', seat: 0 }))).toEqual([]);
  });
});

describe('the creature cards exiled with its Delve ability (CR 702.66a, 607.2a)', () => {
  function delving(seats: 2 | 3 | 4, exiled: readonly string[], kept: readonly string[]) {
    return table(seats)
      .seat(0)
      .hand(DELVER.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard(...exiled, ...kept)
      .seat(1)
      .graveyard(RED_WARD.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  test('the cards the caster exiled count, the ones left in the graveyard and in an opponent graveyard do not', () => {
    const g = delving(3, [FLYER.name, SWAMPER.name, GUARD.name], [TRAMPLER.name, FORESTER.name]);
    g.act(0).cast(DELVER.name, {
      payOptions: [FLYER.name, SWAMPER.name, GUARD.name],
      pay: true,
    });
    g.passAll();
    const id = g.id({ name: DELVER.name, zone: 'battlefield', seat: 0 });
    // Delve is one of its own keywords; the rest are the exiled cards': flying and swampwalk. Defender is not in the list.
    expect(keywordsOf(g, id)).toEqual(
      json({ kind: 'delve' }, { kind: 'flying' }, { kind: 'landwalk', landType: 'Swamp' }),
    );
    g.expect.invariants();
  });

  test('cast without exiling anything it has nothing, whatever the graveyards hold', () => {
    const g = delving(2, [], [FLYER.name]);
    g.act(0).cast(DELVER.name, { payOptions: [], pay: true });
    g.passAll();
    g.expect.zone(DELVER.name, 'battlefield', { seat: 0 });
    expect(keywordsOf(g, g.id({ name: DELVER.name, zone: 'battlefield', seat: 0 }))).toEqual(
      json({ kind: 'delve' }),
    );
  });

  test('a permanent that was not cast has no cards exiled with its delve ability', () => {
    const g = table(2)
      .seat(0)
      .battlefield(DELVER.name)
      .exile(FLYER.name)
      .graveyard(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, g.id({ name: DELVER.name, zone: 'battlefield', seat: 0 }))).toEqual(
      json({ kind: 'delve' }),
    );
  });

  test('an exiled card that leaves exile is a new object and no longer counts; the others stay', () => {
    const g = delving(2, [FLYER.name, TRAMPLER.name], []);
    g.act(0).cast(DELVER.name, { payOptions: [FLYER.name, TRAMPLER.name], pay: true });
    g.passAll();
    const id = g.id({ name: DELVER.name, zone: 'battlefield', seat: 0 });
    expect(keywordsOf(g, id)).toEqual(
      json({ kind: 'delve' }, { kind: 'flying' }, { kind: 'trample' }),
    );
    const flyer = g.id({ name: FLYER.name, zone: 'exile', seat: 0 });
    const back = moveObject(g.state, { object: flyer, to: 'graveyard' });
    if (back.kind !== 'done') throw new Error('not moved');
    expect(keywordsOf({ ...g, state: back.state }, id)).toEqual(
      json({ kind: 'delve' }, { kind: 'trample' }),
    );
  });

  test('a permanent that leaves and comes back is a new object with nothing exiled with it', () => {
    const g = delving(2, [FLYER.name], []);
    g.act(0).cast(DELVER.name, { payOptions: [FLYER.name], pay: true });
    g.passAll();
    const id = g.id({ name: DELVER.name, zone: 'battlefield', seat: 0 });
    const out = moveObject(g.state, { object: id, to: 'hand' });
    if (out.kind !== 'done' || out.newObject === null) throw new Error('not moved');
    const back = moveObject(out.state, { object: out.newObject, to: 'battlefield' });
    if (back.kind !== 'done' || back.newObject === null) throw new Error('not moved');
    expect(keywordsOf({ ...g, state: back.state }, back.newObject)).toEqual(
      json({ kind: 'delve' }),
    );
  });

  test('cancelling the cast puts the cards back and leaves nothing remembered', () => {
    const g = delving(2, [FLYER.name], []);
    const before = g.positionHash();
    g.act(0).cast(DELVER.name, { payOptions: [FLYER.name] });
    g.act(0).cancel();
    g.expect.position(before);
  });
});
