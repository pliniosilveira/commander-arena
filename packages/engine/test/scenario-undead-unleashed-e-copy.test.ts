// "At the beginning of your upkeep, each player mills three cards. You may exile a creature card from among the cards milled this way. If you do, ~ becomes a copy of that card, except it has
// this ability." (Undead Unleashed deck, group 9): `becomeCopy` of `moved` (the card the exile before it moved, now in exile), `permanent`, `withThisAbility`. Pins: CR 707.2 (a copy has the
// copiable values of the card, as they are now: the printed ones are replaced), CR 707.9b (the exception's ability is part of the copiable values), CR 707.3 (counters and other effects are
// not copied), CR 613.2a and 613.7a (a copy effect is a layer 1 effect; the later of two applies last), CR 613.1f (a "loses all abilities" effect of layer 6 applies after the copy whenever
// it began), CR 400.7 (a permanent that left the battlefield is a new object: nothing becomes a copy), CR 608.2c, 608.2d, 400.7j. All cards are SYNTHETIC
// (src/cards/fixtures/synthetic-undead-unleashed-e.ts) or basic lands and real fixtures. The tests hold with two and with three seats.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const SHIFTER = 'SYNTHETIC Mill Shifter';
const SHIFT = 'SYNTHETIC Doppel Shift';
const HEX = 'SYNTHETIC Frog Hex';

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

function withAbility(ability: unknown): CardDefinition {
  const card = syntheticCard('SYNTHETIC Plain Zombie');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
}

const shifterAbility = (): { effect: { effects: unknown[] } } => {
  const face = syntheticCard(SHIFTER).faces[0];
  const ability = face?.abilities.find((a) => a.kind === 'triggered');
  if (ability?.kind !== 'triggered') throw new Error('no trigger');
  return JSON.parse(JSON.stringify(ability));
};

/** The ability with its last effect (the conditional copy) replaced by `last`. */
function withLast(last: unknown) {
  const ability = shifterAbility();
  const effects = [...ability.effect.effects];
  effects[effects.length - 1] = last;
  return { ...ability, effect: { ...ability.effect, effects } };
}

const copy = (extra: object) => ({
  kind: 'conditional',
  condition: { kind: 'didPrevious' },
  effect: {
    kind: 'becomeCopy',
    objects: { kind: 'this' },
    of: { kind: 'moved' },
    duration: 'permanent',
    withThisAbility: true,
    ...extra,
  },
});

describe('the card is a valid card and the shapes that are refused', () => {
  test('valid', () => {
    expect(messages(syntheticCard(SHIFTER))).toEqual([]);
  });

  test('a copy of "that card" needs an effect before it that moved one', () => {
    const ability = shifterAbility();
    const noMove = {
      ...ability,
      effect: {
        ...ability.effect,
        effects: [{ kind: 'gainLife', player: { kind: 'you' }, amount: 1 }, copy({})],
      },
    };
    expect(messages(withAbility(noMove)).length).toBeGreaterThan(0);
  });

  test('"it has this ability" is the ability of a permanent, never a spell', () => {
    const spell = syntheticCard('SYNTHETIC Mill Exile One');
    const face = spell.faces[0];
    const effect = face?.spell?.effect;
    if (face === undefined || effect?.kind !== 'sequence') throw new Error('no spell');
    const bad = {
      ...spell,
      faces: [
        {
          ...face,
          spell: {
            ...face.spell,
            effect: {
              ...effect,
              effects: [
                effects(effect)[0],
                effects(effect)[1],
                (copy({}) as { effect: unknown }).effect,
              ],
            },
          },
        },
      ],
    } as never;
    expect(messages(bad).length).toBeGreaterThan(0);
  });

  test('the duration is a known one and the flag is true', () => {
    expect(messages(withAbility(withLast(copy({ duration: 'forever' })))).length).toBeGreaterThan(
      0,
    );
    expect(
      messages(withAbility(withLast(copy({ withThisAbility: false })))).length,
    ).toBeGreaterThan(0);
    expect(messages(withAbility(withLast(copy({}))))).toEqual([]);
  });
});

function effects(e: { effects: readonly unknown[] }): readonly unknown[] {
  return e.effects;
}

const LABELS = ['abcdef', 'ghijkl', 'mnopqr'];

interface Layout {
  readonly seats: 2 | 3;
  /** Each seat's library, top first (labelled a.. for seat 0, g.. for seat 1, m.. for seat 2), with a few Swamps under them. */
  readonly libraries: readonly (readonly string[])[];
}

const TWO: Layout = {
  seats: 2,
  libraries: [
    ['Grizzly Bears', 'Island', 'Serra Angel'],
    ['Llanowar Elves', 'Lightning Bolt', 'Forest'],
  ],
};

const THREE: Layout = {
  seats: 3,
  libraries: [...TWO.libraries, ['Giant Spider', 'Plains', 'Mountain']],
};

/** Seat 0 controls the shifter (label `s`) at its upkeep with the trigger on the stack; `extra` adds to the builder before it is built (the battlefield of seat 0 first). */
function upkeep(
  layout: Layout,
  extra: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario> = (b) => b,
): ScenarioGame {
  let b = scenario({ seats: layout.seats }).seat(0).battlefield(SHIFTER, { label: 's' });
  b = extra(b);
  for (let seat = 0; seat < layout.seats; seat++) {
    if (seat > 0) b = b.seat(seat as 1 | 2);
    for (const [i, name] of (layout.libraries[seat] ?? []).entries()) {
      b = b.library(name, { label: LABELS[seat]?.[i] ?? `x${seat}${i}` });
    }
    b = b.library('Swamp').library('Swamp').library('Swamp');
  }
  const g = b.at('postcombatMain', { active: layout.seats - 1, turn: 2 }).build();
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}

const copiedAs = (g: ScenarioGame, name: string) => derive(g.state, g.object(name));

describe('~ becomes a copy of the card exiled, for good', () => {
  test('two seats: the Angel of the own graveyard: its name, types, size and keywords replace the printed ones (CR 707.2)', () => {
    const g = upkeep(TWO);
    g.passAll();
    const d = chooseCardsDecision(g);
    // The Bears and the Angel of seat 0 and the Elves of seat 1: the creature cards the mill put into graveyards.
    expect([...d.legal].sort()).toEqual([g.id('a'), g.id('c'), g.id('g')].sort());
    g.act(0).chooseCards('c');
    g.passAll();
    const kin = copiedAs(g, 's');
    expect(kin.name).toBe('Serra Angel');
    expect(kin.subtypes).toEqual(['Angel']);
    expect(kin.colors).toEqual(['W']);
    expect([kin.power, kin.toughness]).toEqual([4, 4]);
    // Flying and vigilance of the Angel: the printed flying alone is not what it has; its abilities are the Angel's and the one it was told to keep, once each.
    expect(kin.abilities.map((a) => a.kind).sort()).toEqual(['keyword', 'keyword', 'triggered']);
    g.expect.derived('s', { keywords: ['flying', 'vigilance'] });
    g.expect.invariants();
  });

  test('the copy has the copiable values of a card that is vanilla: nothing printed stays but the ability (CR 707.9b)', () => {
    const g = upkeep(TWO);
    g.passAll();
    g.act(0).chooseCards('a');
    g.passAll();
    const kin = copiedAs(g, 's');
    expect(kin.name).toBe('Grizzly Bears');
    expect([kin.power, kin.toughness]).toEqual([2, 2]);
    // No flying: the printed keyword is not one of the copiable values of a Grizzly Bears.
    expect(kin.abilities.map((a) => a.kind)).toEqual(['triggered']);
    g.expect.derived('s', { keywords: [] });
  });

  test('three seats: the card of the third graveyard, exiled from it; the others stay', () => {
    const g = upkeep(THREE);
    g.passAll();
    const d = chooseCardsDecision(g);
    expect([...d.legal].sort()).toEqual([g.id('a'), g.id('c'), g.id('g'), g.id('m')].sort());
    g.act(0).chooseCards('m');
    g.passAll();
    expect(copiedAs(g, 's').name).toBe('Giant Spider');
    g.expect.pt('s', 2, 4);
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 1 });
    g.expect.zone('Giant Spider', 'exile');
    g.expect.invariants();
  });

  test('none chosen: it is still the shifter, nothing is exiled and no copy effect exists', () => {
    const g = upkeep(TWO);
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    expect(copiedAs(g, 's').name).toBe(SHIFTER);
    expect(g.state.exile).toEqual([]);
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'copy')).toEqual([]);
  });

  test('the copy lasts past the end of the turn (CR 707.2: no duration)', () => {
    const g = upkeep(TWO);
    g.passAll();
    g.act(0).chooseCards('c');
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(copiedAs(g, 's').name).toBe('Serra Angel');
    g.expect.pt('s', 4, 4);
  });

  test('the ability is a copiable value: a creature that becomes a copy of it later has the ability (CR 707.2, 707.9b)', () => {
    const g = upkeep(TWO, (b) =>
      b
        .hand(SHIFT)
        .battlefield('Island', 'Island', 'Island', 'Island')
        .battlefield('Grizzly Bears', { label: 'bears' }),
    );
    g.passAll();
    g.act(0).chooseCards('c');
    g.passAll();
    g.advanceTo('precombatMain');
    g.act(0).cast(SHIFT, { targets: ['bears', 's'], pay: true });
    g.passAll();
    const bears = copiedAs(g, 'bears');
    expect(bears.name).toBe('Serra Angel');
    expect(bears.abilities.map((a) => a.kind).sort()).toEqual(['keyword', 'keyword', 'triggered']);
  });

  test('a later copy replaces the earlier one (CR 613.7a), and the ability it kept does it again', () => {
    const g = scenario({ seats: 2 })
      .seat(0)
      .battlefield(SHIFTER, { label: 's' })
      .library('Serra Angel', { label: 'a' })
      .library('Island')
      .library('Island')
      .library('Swamp')
      .library('Giant Spider', { label: 'b' })
      .library('Island')
      .library('Island')
      .library('Swamp')
      .seat(1)
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .library('Island')
      .library('Island')
      .library('Island')
      .library('Swamp')
      .at('postcombatMain', { active: 1, turn: 2 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(0).chooseCards('a');
    g.passAll();
    expect(copiedAs(g, 's').name).toBe('Serra Angel');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.act(0).chooseCards('b');
    g.passAll();
    const kin = copiedAs(g, 's');
    expect(kin.name).toBe('Giant Spider');
    expect(kin.abilities.map((a) => a.kind).sort()).toEqual(['keyword', 'triggered']);
    g.expect.invariants();
  });
});

describe('layers and timestamps (CR 613)', () => {
  test('"loses all abilities" that began before the copy still applies after it: layer 6 follows layer 1 (CR 613.1f)', () => {
    const g = upkeep(TWO, (b) => b.hand(HEX).battlefield('Island', 'Island'));
    // In response to the trigger the creature loses its abilities and is a 1/1 blue Frog until end of turn.
    g.act(0).cast(HEX, { targets: ['s'], pay: true });
    g.pass();
    g.pass();
    g.passAll();
    g.act(0).chooseCards('c');
    g.passAll();
    const kin = copiedAs(g, 's');
    // The copy effect is the later one and gives the Angel's values, and the effect of the Hex still takes its abilities away and sets the base size.
    expect(kin.name).toBe('Serra Angel');
    expect(kin.abilities).toHaveLength(0);
    expect([kin.power, kin.toughness]).toEqual([1, 1]);
  });
});

describe('it is a permanent of its own: nothing becomes a copy when it is gone', () => {
  test('it died in response: the card is still exiled and no other permanent changes', () => {
    const g = upkeep(TWO, (b) =>
      b
        .battlefield('Grizzly Bears', { label: 'bears' })
        .seat(1)
        .hand('Lightning Bolt')
        .battlefield('Mountain'),
    );
    g.pass(0);
    g.act(1).cast('Lightning Bolt', { pay: true, targets: ['s'] });
    g.passAll();
    g.expect.zone(SHIFTER, 'graveyard', { seat: 0 });
    g.act(0).chooseCards('c');
    g.passAll();
    g.expect.zone('Serra Angel', 'exile');
    expect(copiedAs(g, 'bears').name).toBe('Grizzly Bears');
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'copy')).toEqual([]);
  });
});
