// The Eldrazi Incursion deck (issue 115), group B: library effects and casting from the top of the library. REAL cards of the golden corpus read through the grammar only (no
// override), defined in an engine scenario and played through applyAction on three and four seats:
// - Mystic Forge ("You may cast artifact spells and colorless spells from the top of your library", CR 601.3, 105.2c, 702.114a; "{T}, Pay 1 life: Exile the top card of your library",
//   CR 119.4, 701.13);
// - Bismuth Mindrender ("that player exiles cards from the top of their library until they exile a nonland card. You may cast that card by paying life equal to the spell's mana value
//   rather than paying its mana cost", CR 701.13, 608.2g, 118.9, 119.4, 202.3);
// - Ancient Stirrings ("You may reveal a colorless card from among them ... Then put the rest on the bottom of your library in any order", CR 105.2c, 701.20a, 401.4);
// - Ugin's Insight ("Scry X, where X is the greatest mana value among permanents you control, then draw three cards", CR 107.3c, 202.3, 701.22a, 701.22b).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const FORGE = real('Mystic Forge');
const BISMUTH = real('Bismuth Mindrender');
const STIRRINGS = real('Ancient Stirrings');
const INSIGHT = real("Ugin's Insight");
const BEARS = 'Grizzly Bears'; // {1}{G}, green
const RING = 'Sol Ring'; // {1}, a colorless artifact
const BOLT = 'Lightning Bolt'; // {R}, red
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const OGRE = parsed('SYNTHETIC Seven Drop Ogre', 'Creature — Ogre', '', {
  manaCost: '{6}{R}',
  power: '7',
  toughness: '7',
});

describe('the cards read', () => {
  test.each([FORGE, BISMUTH, STIRRINGS, INSIGHT])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Mystic Forge: the look, the cast of an artifact or colorless spell from the top, the exile for 1 life', () => {
    expect(FORGE.card.definition.faces[0]?.abilities).toEqual([
      { kind: 'static', static: { kind: 'lookAtTopOfLibrary' } },
      {
        kind: 'static',
        static: {
          kind: 'castFromTopOfLibrary',
          spells: { anyOf: [{ types: ['artifact'] }, { colorless: true }] },
        },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }, { kind: 'payLife', amount: 1 }],
        effect: { kind: 'exileTop', count: 1 },
      },
    ]);
  });

  test('Bismuth Mindrender: the exile from the damaged player, the cast for life', () => {
    const trigger = BISMUTH.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toEqual({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'exileUntilFound',
            players: { kind: 'triggerPlayer' },
            filter: { notTypes: ['land'] },
          },
          {
            kind: 'castFree',
            objects: { kind: 'moved' },
            filter: { notTypes: ['land'] },
            lifeForMana: true,
          },
        ],
      },
    });
  });

  test('Ancient Stirrings: a colorless card to the hand, the rest on the bottom in an order chosen', () => {
    expect(STIRRINGS.card.definition.faces[0]?.spell?.effect).toEqual({
      kind: 'lookAtTop',
      count: 5,
      take: { filter: { colorless: true }, max: 1 },
      rest: 'bottomChosen',
    });
  });

  test('Ugin\'s Insight: X defined before the ", then", read for the scry only', () => {
    expect(INSIGHT.card.definition.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'scry',
          count: {
            kind: 'aggregate',
            how: 'greatest',
            stat: 'manaValue',
            filter: { controller: 'you' },
          },
        },
        { kind: 'draw', player: { kind: 'you' }, count: 3 },
      ],
    });
  });

  test('a definition of X in the middle of a sentence is written into each instruction that says X (CR 107.3c)', () => {
    const def = parsed(
      'SYNTHETIC Middle Where',
      'Sorcery',
      'Scry X, where X is the number of creatures you control, then draw X cards.',
    );
    const count = { kind: 'countOf', filter: { types: ['creature'], controller: 'you' } };
    expect(def.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'scry', count },
        { kind: 'draw', player: { kind: 'you' }, count },
      ],
    });
  });
});

describe('Mystic Forge (CR 601.3, 105.2c, 702.114a, 119.4)', () => {
  const NAME = FORGE.golden.name;
  const blueArtifact = parsed('SYNTHETIC Blue Trinket', 'Artifact', '', {
    manaCost: '{U}',
    colors: ['U'],
  });
  const table = (top: string, active: 0 | 1 = 0) =>
    scenario({ seats: 4 })
      .define(FORGE.card.definition)
      .define(BISMUTH.card.definition)
      .define(blueArtifact)
      .seat(0)
      .library(top, ...FILLER)
      .battlefield(NAME, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active, turn: 3 })
      .build();

  test('a colorless artifact on top is cast from the library, paying its mana cost', () => {
    const g = table(RING);
    g.expect.legal(0, { cast: { name: RING, zone: 'library', seat: 0 } });
    g.act(0).cast({ name: RING, zone: 'library', seat: 0 }, { pay: true });
    g.passAll();
    g.expect.zone(RING, 'battlefield', { seat: 0 });
    g.expect.librarySize(0, FILLER.length);
  });

  test('a colorless spell that is not an artifact (devoid, a black mana cost) is cast from the top', () => {
    const g = table(BISMUTH.golden.name);
    g.act(0).cast({ name: BISMUTH.golden.name, zone: 'library', seat: 0 }, { pay: true });
    g.passAll();
    g.expect.zone(BISMUTH.golden.name, 'battlefield', { seat: 0 });
  });

  test('an artifact that has a color is cast from the top', () => {
    const g = table(blueArtifact.name);
    g.expect.legal(0, { cast: { name: blueArtifact.name, zone: 'library', seat: 0 } });
  });

  test('a colored spell that is not an artifact is not offered, nor is a land played (the ruling)', () => {
    for (const top of [BEARS, BOLT]) {
      const g = table(top);
      g.expect.illegal(0, { cast: { name: top, zone: 'library', seat: 0 } });
    }
    // A land is colorless (the ruling, CR 105.2c), but it is played, never cast.
    const g = table('Forest');
    g.expect.illegal(0, { playLand: { name: 'Forest', zone: 'library', seat: 0 } });
  });

  test('the normal timing applies (the ruling): an artifact is not cast in an opponent turn', () => {
    const g = table(RING, 1);
    g.act(1).pass();
    g.expect.illegal(0, { cast: { name: RING, zone: 'library', seat: 0 } });
  });

  test('{T}, Pay 1 life: the top card is exiled', () => {
    const g = table(BEARS);
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.life(0, 39);
    g.expect.tapped(NAME);
  });
});

describe('Bismuth Mindrender (CR 701.13, 608.2g, 118.9, 119.4, 202.3)', () => {
  const NAME = BISMUTH.golden.name;
  const table = (seats: 3 | 4, top: readonly string[], life = 40) => {
    let b = scenario({ seats })
      .define(BISMUTH.card.definition)
      .define(OGRE)
      .seat(0)
      .life(life)
      .library(...FILLER)
      .battlefield(NAME)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...top, ...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const attack = (g: ReturnType<typeof table>, at: 1 | 2) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME, { player: at });
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('four seats: the damaged player exiles until a nonland card, and the controller casts it for 2 life', () => {
    const g = table(4, ['Forest', 'Island', BEARS]);
    attack(g, 2);
    g.expect.life(2, 36);
    g.expect.zone('Forest', 'exile', { seat: 2 });
    g.expect.zone('Island', 'exile', { seat: 2 });
    g.act(0).chooseCards({ name: BEARS, seat: 2, zone: 'exile' });
    g.expect.life(0, 38);
    g.passAll();
    // The spell was seat 0's, so the permanent is too; the card stays seat 2's.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.objects[g.id({ name: BEARS, zone: 'battlefield' })]?.owner).toBe(2);
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length);
    for (const seat of [1, 3] as const) g.expect.life(seat, 40);
  });

  test('three seats: only the player dealt damage exiles', () => {
    const g = table(3, [BEARS]);
    attack(g, 2);
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length);
  });

  test('declined (the ruling): the card stays in exile and no life is paid', () => {
    const g = table(4, [BEARS]);
    attack(g, 2);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    g.expect.life(0, 40);
  });

  test('a life total below the mana value cannot pay it: the card is not offered (CR 119.4)', () => {
    const g = table(4, [OGRE.name], 6);
    attack(g, 2);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(OGRE.name, 'exile', { seat: 2 });
    g.expect.life(0, 6);
  });

  test('timing is ignored (the ruling): an instant-speed cast of a sorcery-speed card during combat, here a burn spell for 1 life', () => {
    const g = table(4, [BOLT]);
    attack(g, 2);
    g.act(0).chooseCards({ name: BOLT, seat: 2, zone: 'exile' });
    g.act(0).chooseTargets({ player: 3 });
    g.expect.life(0, 39);
    g.passAll();
    g.expect.life(3, 37);
  });
});

describe('Ancient Stirrings (CR 105.2c, 701.20a, 401.4)', () => {
  const NAME = STIRRINGS.golden.name;
  const table = (seats: 3 | 4) => {
    let b = scenario({ seats })
      .define(STIRRINGS.card.definition)
      .define(BISMUTH.card.definition)
      .seat(0)
      .hand(NAME)
      .battlefield('Forest')
      .library(BEARS, { label: 'a' })
      .library(BISMUTH.golden.name, { label: 'b' })
      .library(RING, { label: 'c' })
      .library('Forest', { label: 'd' })
      .library(BOLT, { label: 'e' })
      .library('Mountain', { label: 'f' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const cast = (g: ReturnType<typeof table>) => {
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
  };

  test('only the colorless cards of the five are offered: an artifact, a devoid card and a land (the ruling)', () => {
    const g = table(4);
    cast(g);
    const pending = g.state.pending;
    expect(pending?.kind).toBe('chooseCards');
    if (pending?.kind !== 'chooseCards') return;
    expect([...pending.legal].sort()).toEqual([g.id('b'), g.id('c'), g.id('d')].sort());
    expect(pending.max).toBe(1);
  });

  test('the card taken goes to the hand, the rest to the bottom in the order chosen', () => {
    const g = table(3);
    cast(g);
    g.act(0).chooseCards('b');
    g.act(0).arrange({ top: [], other: ['e', 'a', 'd', 'c'] });
    g.expect.zone(BISMUTH.golden.name, 'hand', { seat: 0 });
    expect(g.state.seats[0]?.library).toEqual(['f', 'e', 'a', 'd', 'c'].map((l) => g.id(l)));
  });

  test('none may be taken: all five go to the bottom', () => {
    const g = table(4);
    cast(g);
    g.act(0).chooseCards();
    g.act(0).arrange({ top: [], other: ['a', 'b', 'c', 'd', 'e'] });
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.library[0]).toBe(g.id('f'));
  });
});

describe("Ugin's Insight (CR 107.3c, 202.3, 701.22a, 701.22b)", () => {
  const NAME = INSIGHT.golden.name;
  const table = (permanents: readonly string[]) =>
    scenario({ seats: 4 })
      .define(INSIGHT.card.definition)
      .define(FORGE.card.definition)
      .define(OGRE)
      .seat(0)
      .hand(NAME)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', ...permanents)
      .library('Plains', { label: 'a' })
      .library('Plains', { label: 'b' })
      .library('Plains', { label: 'c' })
      .library('Plains', { label: 'd' })
      .library('Plains', { label: 'e' })
      .library('Plains', { label: 'f' })
      .library('Plains', { label: 'g' })
      .seat(1)
      // An opponent's permanent of a greater mana value does not count.
      .battlefield(OGRE.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('X is the greatest mana value among your permanents (Mystic Forge, 4; Sol Ring, 1): scry 4, then draw three', () => {
    const g = table([FORGE.golden.name, RING]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    const pending = g.state.pending;
    if (pending?.kind !== 'arrangeCards') throw new Error('no scry');
    expect(pending.cards).toHaveLength(4);
    g.act(0).arrange({ top: ['c'], other: ['a', 'b', 'd'] });
    g.expect.handSize(0, 3);
    expect(g.state.seats[0]?.hand).toEqual(
      expect.arrayContaining(['c', 'e', 'f'].map((l) => g.id(l))),
    );
  });

  test('X is 0 with only lands (the ruling): no scry, three cards drawn', () => {
    const g = table([]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('arrangeCards');
    g.expect.handSize(0, 3);
  });
});
