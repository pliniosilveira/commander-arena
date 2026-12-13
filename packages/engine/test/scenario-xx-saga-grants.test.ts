// A Saga chapter that gives its Saga abilities for good (Urza's Saga): "This Saga gains \"{T}: Add {C}.\"", "... gains \"{2}, {T}: Create a 0/0 ... Construct ... token with '...'\"",
// and a search for "an artifact card with mana cost {0} or {1}".
// Pins: CR 611.2a (an effect of a resolving ability with no duration lasts for the rest of the game), CR 613.1f (the abilities an object has are read in layer 6), CR 113.6g and 602.2
// (a given ability is the object's own: its controller activates it), CR 605.1a (a mana ability), CR 111.4 and 113.1 (a token made by an effect has the abilities the effect gives it),
// CR 604.2 and 611.3a (a static ability of the token counts what it counts at every moment), CR 400.7 (an object that leaves the battlefield is a new one: it has none of the given
// abilities), CR 202.1 and 107.4a (a mana cost is the symbols printed, not a mana value: an object with no mana cost has no mana cost {0}), CR 701.23 (search).
// Cards: the SYNTHETIC "Forge Saga" and artifacts of this file, the real Sol Ring and the basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SAGA = 'SYNTHETIC Forge Saga';
const ZERO = 'SYNTHETIC Zero Trinket'; // artifact, mana cost {0}
const ONE = 'SYNTHETIC One Trinket'; // artifact, mana cost {1}
const TWO = 'SYNTHETIC Two Trinket'; // artifact, mana cost {2}
const ONE_G = 'SYNTHETIC Green Trinket'; // artifact, mana cost {1}{G}
const CREATURE_ONE = 'SYNTHETIC One Creature'; // artifact creature, mana cost {1}
const NO_COST = 'SYNTHETIC Costless Trinket'; // artifact with no mana cost (mana value 0)
const SPECIAL_LAND = 'SYNTHETIC Costless Land'; // land with no mana cost, not an artifact

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const artifact = (
  name: string,
  manaCost: readonly string[] | null,
  types: readonly ('artifact' | 'creature')[] = ['artifact'],
) =>
  singleFaceCard({
    name,
    manaCost,
    types,
    subtypes: [],
    colors: [],
    colorIdentity: [],
    ...(types.some((t) => t === 'creature') ? { power: 1, toughness: 1 } : {}),
    oracleText: '',
    abilities: [],
  });

const THIS = { kind: 'this' } as const;
const ARTIFACTS_YOU_CONTROL = { types: ['artifact'], controller: 'you' } as const;

const forgeSaga = (() => {
  const base = singleFaceCard({
    name: SAGA,
    manaCost: null,
    types: ['enchantment', 'land'],
    subtypes: ['Saga'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'I — This Saga gains "{T}: Add {C}."\nII — This Saga gains "{2}, {T}: Create a 0/0 colorless Construct artifact creature token with \'This token gets +1/+1 for each artifact you control.\'"\nIII — Search your library for an artifact card with mana cost {0} or {1}, put it onto the battlefield, then shuffle.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 1, to: 1 },
        effect: {
          kind: 'grantAbility',
          objects: THIS,
          duration: 'permanent',
          abilities: [
            {
              kind: 'mana',
              cost: [{ kind: 'tap' }],
              production: { kind: 'fixed', mana: ['C'] },
            },
          ],
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 2, to: 2 },
        effect: {
          kind: 'grantAbility',
          objects: THIS,
          duration: 'permanent',
          abilities: [
            {
              kind: 'activated',
              cost: [{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }],
              effect: {
                kind: 'createToken',
                count: 1,
                token: {
                  kind: 'custom',
                  definition: {
                    name: 'Construct',
                    manaCost: null,
                    supertypes: [],
                    types: ['artifact', 'creature'],
                    subtypes: ['Construct'],
                    colors: [],
                    power: 0,
                    toughness: 0,
                    loyalty: null,
                    defense: null,
                    oracleText: 'This creature gets +1/+1 for each artifact you control.',
                    abilities: [
                      {
                        kind: 'static',
                        static: {
                          kind: 'modifyPt',
                          subject: THIS,
                          power: { kind: 'countOf', filter: ARTIFACTS_YOU_CONTROL },
                          toughness: { kind: 'countOf', filter: ARTIFACTS_YOU_CONTROL },
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 3, to: 3 },
        effect: {
          kind: 'search',
          player: { kind: 'you' },
          filter: { types: ['artifact'], manaCostOneOf: [['0'], ['1']] },
          max: 1,
          destinations: [{ zone: 'battlefield', count: 1 }],
          reveal: false,
          shuffle: true,
        },
      },
    ],
  });
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return { ...base, layout: 'saga' as const, faces: [{ ...face, finalChapter: 3 }] };
})();

const library = [
  artifact(ZERO, ['0']),
  artifact(ONE, ['1']),
  artifact(TWO, ['2']),
  artifact(ONE_G, ['1', 'G']),
  artifact(CREATURE_ONE, ['1'], ['artifact', 'creature']),
  artifact(NO_COST, null),
  singleFaceCard({
    name: SPECIAL_LAND,
    manaCost: null,
    types: ['land'],
    subtypes: [],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [],
  }),
];

/** The Saga in hand, `battlefield` permanents for its controller and plain libraries. */
function build(options: { battlefield?: readonly string[] } = {}): ScenarioGame {
  let b = scenario().seat(0).define(forgeSaga);
  for (const c of library) b = b.define(c);
  b = b.hand(SAGA);
  if (options.battlefield !== undefined) b = b.battlefield(...options.battlefield);
  return b
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain')
    .build();
}

const resolveTop = (g: ScenarioGame) => {
  g.pass();
  g.pass();
};

/** The abilities an object has now, by kind. */
const kindsOf = (g: ScenarioGame, name: string): string[] =>
  derive(g.state, g.object(g.id(name))).abilities.map((a) => a.kind);

describe('the card is valid', () => {
  test('the engine validation accepts it', () => {
    expect(validateCard(forgeSaga)).toEqual([]);
  });
});

describe('chapter I: "This Saga gains \\"{T}: Add {C}.\\"" (CR 611.2a, 613.1f, 605.1a)', () => {
  test('before it resolves the Saga has no mana ability; after, it taps for {C}', () => {
    const g = build();
    g.act(0).playLand(SAGA);
    g.expect.counters(SAGA, { lore: 1 });
    expect(kindsOf(g, SAGA)).not.toContain('mana');
    resolveTop(g);
    expect(kindsOf(g, SAGA)).toContain('mana');
    g.act(0).tapForMana(SAGA);
    g.expect.pool(0, 'C');
    g.expect.tapped(SAGA);
    g.expect.invariants();
  });

  test('it keeps the ability on the later turns (for good, not until end of turn)', () => {
    const g = build();
    g.act(0).playLand(SAGA);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.counters(SAGA, { lore: 2 });
    expect(kindsOf(g, SAGA)).toContain('mana');
  });

  test('the opponent cannot tap it for mana', () => {
    const g = build();
    g.act(0).playLand(SAGA);
    resolveTop(g);
    const id = g.id(SAGA);
    const theirs = g.legalActions(1).filter((a) => a.kind === 'activateAbility' && a.source === id);
    expect(theirs).toEqual([]);
  });
});

describe('chapter II: "This Saga gains \\"{2}, {T}: Create a 0/0 ... Construct ... token ...\\"" (CR 602.2, 111.4)', () => {
  /** Chapters I and II have resolved; two Plains and a Sol Ring-like source to pay with are on the battlefield. */
  function atChapterTwo(battlefield: readonly string[] = ['Plains', 'Plains']) {
    const g = build({ battlefield });
    g.act(0).playLand(SAGA);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    return g;
  }

  test('the Saga then has an activated ability, which makes a Construct token that counts artifacts live', () => {
    const g = atChapterTwo();
    expect(kindsOf(g, SAGA)).toContain('activated');
    g.act(0).activate(SAGA, { pay: true });
    resolveTop(g);
    g.expect.zone('Construct', 'battlefield', { seat: 0 });
    g.expect.tapped(SAGA);
    // The token is an artifact itself: it counts itself, so a lone Construct is a 1/1.
    g.expect.pt('Construct', 1, 1);
    g.expect.invariants();
  });

  test('the count is live: another artifact arriving or leaving changes the size at once (CR 611.3a)', () => {
    const g = atChapterTwo(['Plains', 'Plains', 'Sol Ring']);
    g.act(0).activate(SAGA, { pay: true });
    resolveTop(g);
    // The Construct and the Sol Ring.
    g.expect.pt('Construct', 2, 2);
  });

  test('a Construct counts only the artifacts its own controller controls', () => {
    const g = scenario()
      .seat(0)
      .define(forgeSaga)
      .hand(SAGA)
      .battlefield('Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .battlefield('Sol Ring')
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).playLand(SAGA);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    g.act(0).activate(SAGA, { pay: true });
    resolveTop(g);
    g.expect.pt('Construct', 1, 1);
  });

  test('the Saga taps as part of the cost, so it cannot be activated twice and its mana ability cannot pay for it', () => {
    const g = atChapterTwo();
    g.act(0).activate(SAGA, { pay: true });
    resolveTop(g);
    const id = g.id(SAGA);
    const again = g
      .legalActions(0)
      .filter(
        (a) =>
          (a.kind === 'activateAbility' && a.source === id) ||
          (a.kind === 'activate' && a.object === id),
      );
    expect(again).toEqual([]);
  });

  test('an artifact leaving the battlefield shrinks the Construct at once (CR 611.3a)', () => {
    const g = scenario()
      .seat(0)
      .define(forgeSaga)
      .hand(SAGA, 'SYNTHETIC Artifact Smash')
      .battlefield('Plains', 'Plains', 'Mountain', 'Sol Ring')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).playLand(SAGA);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    g.act(0).activate(SAGA, { pay: true });
    resolveTop(g);
    g.expect.pt('Construct', 2, 2);
    g.act(0).cast('SYNTHETIC Artifact Smash', { targets: ['Sol Ring'], pay: true });
    resolveTop(g);
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.pt('Construct', 1, 1);
  });

  test('a Saga that is exiled and returns is a new object with none of the given abilities (CR 400.7, 714.3a)', () => {
    const g = scenario()
      .seat(0)
      .define(forgeSaga)
      .hand(SAGA, 'SYNTHETIC Saga Flicker')
      .battlefield('Plains', 'Island')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).playLand(SAGA);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    expect(kindsOf(g, SAGA)).toEqual(expect.arrayContaining(['mana', 'activated']));
    g.act(0).cast('SYNTHETIC Saga Flicker', { targets: [SAGA], pay: true });
    resolveTop(g);
    g.expect.counters(SAGA, { lore: 1 });
    expect(kindsOf(g, SAGA)).not.toContain('mana');
    expect(kindsOf(g, SAGA)).not.toContain('activated');
  });

  test('chapter III with nothing to find still ends the Saga: it is sacrificed once the ability has resolved', () => {
    const g = atChapterTwo();
    g.advanceTo('precombatMain', { turn: 7 });
    resolveTop(g);
    g.expect.zone(SAGA, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe('chapter III: "Search your library for an artifact card with mana cost {0} or {1}" (CR 701.23, 202.1)', () => {
  /** The Saga with two lore counters on the battlefield; the library starts with the named cards; chapter III is on the stack's way. */
  function atChapterThree(cards: readonly string[]) {
    let b = scenario().seat(0).define(forgeSaga);
    for (const c of library) b = b.define(c);
    const g = b
      .battlefield(SAGA, { counters: { lore: 2 } })
      // The first card of the library is drawn in the draw step before chapter III.
      .library('Plains', ...cards, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.counters(SAGA, { lore: 3 });
    resolveTop(g);
    return g;
  }

  const offeredNames = (g: ScenarioGame): string[] => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    return d.legal.map((id) => derive(g.state, g.object(id)).name).sort();
  };

  test('the prompt says which cost the card must have', () => {
    const g = atChapterThree([ZERO, ONE]);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.prompt).toBe(
      'Choose up to one artifact card with mana cost {0} or {1}; it goes onto the battlefield. Then your library is shuffled.',
    );
  });

  test('exactly the artifacts whose mana cost is {0} or {1} are offered', () => {
    const g = atChapterThree([ZERO, ONE, TWO, ONE_G, CREATURE_ONE, NO_COST, SPECIAL_LAND]);
    expect(offeredNames(g)).toEqual([CREATURE_ONE, ONE, ZERO].sort());
  });

  test('a card with no mana cost is not one with mana cost {0}, though its mana value is 0 (CR 202.1b)', () => {
    const g = atChapterThree([NO_COST, SPECIAL_LAND, ZERO]);
    expect(offeredNames(g)).toEqual([ZERO]);
  });

  test('the chosen card enters the battlefield under its owner control and the library is shuffled', () => {
    const g = atChapterThree([TWO, ONE, ZERO]);
    g.act(0).chooseCards(ONE);
    g.expect.zone(ONE, 'battlefield', { seat: 0 });
    g.expect.zone(ZERO, 'library', { seat: 0 });
    g.expect.zone(TWO, 'library', { seat: 0 });
    expect(g.events.some((e) => e.kind === 'librarySearched')).toBe(true);
    g.expect.zone(SAGA, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with no card that matches the search finds nothing and the Saga is still sacrificed (CR 701.23b)', () => {
    const g = atChapterThree([TWO, ONE_G, NO_COST, SPECIAL_LAND]);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(SAGA, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
