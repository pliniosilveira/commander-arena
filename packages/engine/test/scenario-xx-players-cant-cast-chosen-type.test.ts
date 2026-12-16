// "As this creature enters, choose artifact, enchantment, instant, sorcery, or planeswalker. Players can't cast spells of the chosen type." (Archon of Valor's Reach, the shape
// of it): the replacement `asEntersChoose` of `cardType` among listed `options` (CR 614.12a, 205.2a) and the static `playersCantCastSpells` of the spells `chosenCardType` describes
// (CR 101.2, 601.2, 604.1, 607.2d). Whether a spell can be cast is decided before its costs are paid (CR 601.2, 101.2: "can't" beats "can"), for every player, the permanent's
// controller included, whoever controls the permanent; two permanents each have a restriction of their own; it ends when the permanent leaves (CR 400.7).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-cast-chosen-type.ts); Lightning Bolt, Divination, Sol Ring and Grizzly Bears are the fixtures of real cards.
import { describe, expect, test } from 'vitest';
import { type ChooseOptionDecision, syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const ARCHON = 'SYNTHETIC Archon of Quiet'; // 5/6 flier: as it enters choose one of five card types; players can't cast spells of it
const BOLT = 'Lightning Bolt'; // instant
const DIVINATION = 'Divination'; // sorcery
const RING = 'Sol Ring'; // artifact
const BEARS = 'Grizzly Bears'; // creature
const ISLANDS = { count: 12 } as const;

/** Seats 0 to `seats - 1` each with a hand of an instant, a sorcery, an artifact and a creature and the mana to cast any of them; seat 0 has `archon` on the battlefield. */
function table(seats: 2 | 3 | 4, chosen: 'artifact' | 'instant' | 'sorcery' | 'planeswalker') {
  let b = scenario({ seats });
  for (let s = 0; s < seats; s += 1) {
    b = b
      .seat(s)
      .hand(BOLT, DIVINATION, RING, BEARS)
      .battlefield('Mountain', 'Island', 'Island', 'Forest', 'Forest', 'Plains')
      .library('Island', ISLANDS);
  }
  return b
    .seat(0)
    .battlefield(ARCHON, { chosen: { cardType: chosen } })
    .build();
}

describe('players can not cast spells of the chosen type', () => {
  test('instant chosen: the instant is not cast by the controller; the other types are', () => {
    const g = table(2, 'instant');
    g.expect.illegal(0, { cast: BOLT });
    for (const name of [DIVINATION, RING, BEARS]) g.expect.legal(0, { cast: name });
    g.expect.invariants();
  });

  test('sorcery chosen: the sorcery is not cast, the instant is', () => {
    const g = table(2, 'sorcery');
    g.expect.illegal(0, { cast: DIVINATION });
    for (const name of [BOLT, RING, BEARS]) g.expect.legal(0, { cast: name });
  });

  test('artifact chosen: the artifact is not cast', () => {
    const g = table(2, 'artifact');
    g.expect.illegal(0, { cast: RING });
    for (const name of [BOLT, DIVINATION, BEARS]) g.expect.legal(0, { cast: name });
  });

  test('a type no card in hand has changes nothing', () => {
    const g = table(2, 'planeswalker');
    for (const name of [BOLT, DIVINATION, RING, BEARS]) g.expect.legal(0, { cast: name });
  });

  test('every player is stopped, not only the opponents of the controller (3 and 4 seats)', () => {
    for (const seats of [3, 4] as const) {
      const g = table(seats, 'instant');
      // Seat 0 controls the Archon; the others get priority in turn after it passes, and the instant is closed to each.
      g.expect.illegal(0, { cast: BOLT });
      for (let s = 1; s < seats; s += 1) {
        g.pass(s - 1);
        g.expect.illegal(s, { cast: BOLT });
      }
      // The same table with another type chosen: the instant is open to every seat (the closing above is the restriction, not the timing).
      const open = table(seats, 'planeswalker');
      for (let s = 1; s < seats; s += 1) {
        open.pass(s - 1);
        open.expect.legal(s, { cast: BOLT });
      }
    }
  });

  test('a permanent an opponent controls stops the controller of the spell too', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand(BOLT, BEARS)
      .battlefield('Mountain', 'Forest', 'Forest')
      .library('Island', ISLANDS)
      .seat(1)
      .battlefield(ARCHON, { chosen: { cardType: 'instant' } })
      .library('Island', ISLANDS)
      .seat(2)
      .library('Island', ISLANDS)
      .build();
    g.expect.illegal(0, { cast: BOLT });
    g.expect.legal(0, { cast: BEARS });
  });

  test('it is legality, not payment: the spell is not offered whatever could be paid or sacrificed (CR 601.2)', () => {
    const g = table(2, 'instant');
    expect(g.act(0).try.cast(BOLT).ok).toBe(false);
    g.expect.zone(BOLT, 'hand', { seat: 0 });
  });

  test('two of them, each with a type of its own, stop both types', () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT, DIVINATION, RING, BEARS)
      .battlefield(ARCHON, { chosen: { cardType: 'instant' } })
      .battlefield(ARCHON, { chosen: { cardType: 'sorcery' } })
      .battlefield('Mountain', 'Island', 'Island', 'Forest', 'Forest', 'Plains')
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    g.expect.illegal(0, { cast: BOLT });
    g.expect.illegal(0, { cast: DIVINATION });
    g.expect.legal(0, { cast: RING });
    g.expect.legal(0, { cast: BEARS });
  });

  test('it ends when the permanent leaves the battlefield (CR 400.7)', () => {
    const g = scenario()
      .seat(0)
      .hand(DIVINATION)
      .battlefield('Island', 'Island', 'Island')
      .library('Island', ISLANDS)
      .seat(1)
      .hand('Murder')
      .battlefield(ARCHON, { chosen: { cardType: 'sorcery' } })
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library('Island', ISLANDS)
      .build();
    g.expect.illegal(0, { cast: DIVINATION });
    g.pass(0);
    g.act(1).cast('Murder', { targets: [ARCHON], pay: true });
    g.passAll();
    g.expect.zone(ARCHON, 'graveyard', { seat: 1 });
    g.expect.legal(0, { cast: DIVINATION });
  });
});

describe('"As this creature enters, choose artifact, enchantment, instant, sorcery, or planeswalker" (CR 614.12a)', () => {
  const cast = () => {
    const g = scenario()
      .seat(0)
      .hand(ARCHON, BOLT, DIVINATION)
      .battlefield('Mountain', 'Mountain', 'Forest', 'Forest', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .build();
    g.act(0).cast(ARCHON, { pay: true });
    g.passAll();
    return g;
  };
  const question = (g: ScenarioGame): ChooseOptionDecision => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${d?.kind}`);
    return d;
  };

  test('the controller picks one of the five listed types as it resolves, and the restriction follows the pick', () => {
    const g = cast();
    const d = question(g);
    expect(d.seat).toBe(0);
    expect(d.options).toEqual(['artifact', 'enchantment', 'instant', 'sorcery', 'planeswalker']);
    // Nothing is cast between the permanent's arrival and the choice: it is a replacement effect and no player has priority (CR 614.12a, 117.3).
    g.expect.noObject(ARCHON, { zone: 'battlefield' });
    expect(g.act(0).try.action({ kind: 'chooseOption', option: 'creature' }).ok).toBe(false);
    g.act(0).chooseOption('sorcery');
    g.expect.chosen(ARCHON, { cardType: 'sorcery' });
    g.expect.illegal(0, { cast: DIVINATION });
    g.expect.legal(0, { cast: BOLT });
    g.expect.invariants();
  });
});

describe('the shape is checked (validateCard)', () => {
  const base = syntheticCard(ARCHON);
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  const withAbilities = (abilities: unknown[]) =>
    ({ ...base, faces: [{ ...face, abilities }] }) as never;
  const choose = {
    kind: 'replacement',
    replacement: { kind: 'asEntersChoose', what: 'cardType' },
  };
  const restrict = (spells: unknown) => ({
    kind: 'static',
    static: { kind: 'playersCantCastSpells', spells },
  });

  test('the fixture is valid', () => {
    expect(validateCard(base)).toEqual([]);
  });
  test('the chosen type needs the choice, and the spells must be a filter', () => {
    expect(validateCard(withAbilities([choose, restrict({ chosenCardType: true })]))).toEqual([]);
    expect(
      validateCard(withAbilities([restrict({ chosenCardType: true })])).length,
    ).toBeGreaterThan(0);
    expect(validateCard(withAbilities([choose, restrict(undefined)])).length).toBeGreaterThan(0);
  });
  test('the filter describes a spell: it names no zone', () => {
    expect(
      validateCard(withAbilities([choose, restrict({ chosenCardType: true, zone: 'hand' })]))
        .length,
    ).toBeGreaterThan(0);
  });
});
