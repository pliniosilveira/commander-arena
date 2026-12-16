// "Whenever this creature attacks or blocks, target opponent reveals cards from the top of their library until they reveal a creature card. This creature becomes a copy of that card until end of
// turn. Then that player puts all cards revealed this way on the bottom of their library in a random order." (Nascent Metamorph, issue 197 group G7): `revealUntil` of the library of the
// target opponent with `put: 'none'` and `rest: 'stay'`, `becomeCopy` of the card found (`moved`) while it is still in the library, then `bottomRevealed`, the card found among the cards revealed.
// Pins: CR 701.20a (reveal until: every card revealed is shown, the card found stays where it is), CR 707.2 and 707.2b (the copiable values of a card in a library), CR 613.1a and 611.2a
// (a layer 1 effect until end of turn), CR 401.4 and 401.5 (all cards revealed to the bottom, in a random order, the card found included), CR 704.5j (the legend rule), CR 608.2b (a target that
// is gone), CR 102.2 and 115.1 (target opponent: one of several). Rulings (2020-04-17): no creature card means no copy and the cards come back in a random order; the creature card is put onto
// the bottom along with the others; an effect that began to apply to the creature before it became a copy continues to apply. The cards are the SYNTHETIC ones of this file and basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { graveyardNames, libraryNames } from './scry-helpers';

const META = 'SYNTHETIC Shape Mimic';
const BIG = 'SYNTHETIC Library Brute';
const LEGEND = 'SYNTHETIC Library Legend';
const ZAP = 'SYNTHETIC Mimic Boost';
const PADDING = Array.from({ length: 14 }, () => 'Plains');

// "Whenever this creature attacks or blocks, target opponent reveals cards from the top of their library until they reveal a creature card. ~ becomes a copy of that card until end of turn.
// Then that player puts all cards revealed this way on the bottom of their library in a random order."
// (An "or" trigger is one ability per event once lowered, CR 603.2c.)
const mimicAbility = (kind: 'attacks' | 'blocks') => ({
  kind: 'triggered' as const,
  trigger: { kind, what: { kind: 'this' as const } },
  targets: [{ id: 't1', what: { kind: 'player' as const, filter: 'opponent' as const } }],
  effect: {
    kind: 'sequence' as const,
    effects: [
      {
        kind: 'revealUntil' as const,
        filter: { types: ['creature' as const] },
        from: { kind: 'target' as const, id: 't1' },
        put: 'none' as const,
        rest: 'stay' as const,
      },
      {
        kind: 'becomeCopy' as const,
        objects: { kind: 'this' as const },
        of: { kind: 'moved' as const },
        duration: 'untilEndOfTurn' as const,
      },
      { kind: 'bottomRevealed' as const },
    ],
  },
});

const mimic = singleFaceCard({
  name: META,
  manaCost: ['1', 'U'],
  types: ['creature'],
  subtypes: ['Shapeshifter'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText: 'Whenever this creature attacks or blocks, ...',
  abilities: [mimicAbility('attacks'), mimicAbility('blocks')],
});

const brute = singleFaceCard({
  name: BIG,
  manaCost: ['3', 'G'],
  types: ['creature'],
  subtypes: ['Ape'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 4,
  toughness: 5,
  oracleText: 'Trample',
  abilities: [{ kind: 'keyword', keyword: { kind: 'trample' } }],
});

const legend = singleFaceCard({
  name: LEGEND,
  manaCost: ['1', 'G'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: '',
  abilities: [],
});

// A spell that gives +2/+2 to a creature until end of turn, to check that an effect that began before the copy keeps applying (ruling 2020-04-17).
const boost = singleFaceCard({
  name: ZAP,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Target creature gets +2/+2 until end of turn.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'modifyPt',
      objects: { kind: 'target', id: 't1' },
      power: 2,
      toughness: 2,
      duration: 'untilEndOfTurn',
    },
  },
});

test('the SYNTHETIC cards are valid', () => {
  expect(validateCard(mimic)).toEqual([]);
});

/** Seat 0 attacks with the mimic (three seats); `library` is the top of seat 1's library, top first. */
const attack = (library: readonly string[], target: 1 | 2 = 1, extra: readonly string[] = []) => {
  const g = scenario({ seats: 3 })
    .define(mimic)
    .define(brute)
    .define(legend)
    .define(boost)
    .seat(0)
    .library(...PADDING)
    .battlefield(META, 'Island', ...extra)
    .hand(ZAP)
    .seat(1)
    .library(...library, 'Island', 'Island', ...PADDING)
    .seat(2)
    .library('Forest', 'Forest', BIG, ...PADDING)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: META, target: { player: 1 } }]);
  if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets({ player: target });
  return g;
};

const settle = (g: ScenarioGame) => {
  g.passAll();
  return g;
};

describe('reveal until a creature card, become a copy of it, all cards revealed to the bottom', () => {
  test('the mimic becomes a copy of the first creature card, which goes to the bottom with the cards revealed before it', () => {
    const g = settle(attack(['Plains', 'Swamp', BIG, 'Island']));
    const d = derive(g.state, g.object(META));
    expect(d.name).toBe(BIG);
    expect(d.power).toBe(4);
    expect(d.toughness).toBe(5);
    expect(d.subtypes).toEqual(['Ape']);
    // The cards revealed (Plains, Swamp and the creature card) are on the bottom, in an order the generator chose; the creature card too (ruling 2020-04-17).
    const library = libraryNames(g, 1);
    expect(library.slice(0, 3)).toEqual(['Island', 'Island', 'Island']);
    expect(library.slice(-3).sort()).toEqual(['Plains', 'Swamp', BIG].sort());
    expect(library).toHaveLength(6 + PADDING.length);
    g.expect.invariants();
  });

  test('the copy lasts until end of turn only', () => {
    const g = settle(attack([BIG]));
    expect(derive(g.state, g.object(META)).name).toBe(BIG);
    g.advanceTo('end');
    expect(derive(g.state, g.object(META)).name).toBe(BIG);
    g.advanceTo('upkeep');
    expect(g.state.turn.activeSeat).toBe(1);
    expect(derive(g.state, g.object(META)).name).toBe(META);
  });

  test('with no creature card in the library the whole library is revealed, nothing is copied and the cards come back', () => {
    const g = settle(attack(['Plains', 'Swamp']));
    expect(derive(g.state, g.object(META)).name).toBe(META);
    // The cards revealed are the whole library (the padding too, which holds no creature card): all go back, in an order of the generator's.
    expect(libraryNames(g, 1).sort()).toEqual(
      ['Island', 'Island', 'Plains', 'Swamp', ...PADDING].sort(),
    );
    g.expect.invariants();
  });

  test('only the target opponent reveals: the library of the other opponent is untouched', () => {
    const g = settle(attack(['Plains', LEGEND], 1));
    expect(derive(g.state, g.object(META)).name).toBe(LEGEND);
    expect(libraryNames(g, 2).slice(0, 3)).toEqual(['Forest', 'Forest', BIG]);
    const g2 = settle(attack(['Plains', LEGEND], 2));
    expect(derive(g2.state, g2.object(META)).name).toBe(BIG);
    expect(libraryNames(g2, 1).slice(0, 4)).toEqual(['Plains', LEGEND, 'Island', 'Island']);
  });

  test('an effect that began to apply before the copy keeps applying', () => {
    const g = attack(['Plains', BIG]);
    g.act(0).cast(ZAP, { targets: [{ name: META }], pay: true });
    settle(g);
    const d = derive(g.state, g.object(META));
    expect(d.name).toBe(BIG);
    // 4/5 copy and the +2/+2 of the spell that was cast before the trigger resolved.
    expect([d.power, d.toughness]).toEqual([6, 7]);
  });

  test('a legendary copy meets the legend rule', () => {
    const g = settle(attack(['Plains', LEGEND], 1, [LEGEND]));
    // The copy is a legendary permanent named like the one already there: its controller keeps one (CR 704.5j).
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(META);
    const onBattlefield = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.controller === 0 && derive(g.state, o).name === LEGEND,
    );
    expect(onBattlefield).toHaveLength(1);
    expect(graveyardNames(g, 0)).toHaveLength(1);
    g.expect.invariants();
  });
});
