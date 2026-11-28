// Suspect (CR 701.60): the keyword action and the designation, with "goad all suspected creatures" and the filter that names them.
// Pins: CR 701.60a (the creature becomes suspected until it leaves the battlefield), CR 701.60b (a designation, neither an ability nor a copiable value), CR 701.60c (menace and
// "this creature can't block" while suspected), CR 701.60d (a suspected permanent can't become suspected again), CR 400.7 (a new object after a zone change), CR 613.1f (losing all
// abilities removes menace and can't block, not the designation), CR 701.15a (goad), CR 509.1b (can't block).
// Cards: SYNTHETIC cards of this file, Grizzly Bears and the basic lands. Every group test runs at three seats.
import { describe, expect, test } from 'vitest';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { getView } from '../src/view';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const SUSPECT = 'SYNTHETIC Suspect Spell'; // Instant. Suspect target creature.
const SUSPECT_ALL = 'SYNTHETIC Suspect All Spell'; // Instant. Suspect target creature. Goad all suspected creatures.
const STRIP = 'SYNTHETIC Strip Spell'; // Instant. Target creature loses all abilities until end of turn.
const BOUNCE = 'SYNTHETIC Bounce Spell'; // Instant. Return target creature to its owner's hand.

const T1 = { kind: 'target', id: 't1' } as const;
const CREATURE = { zone: 'battlefield', types: ['creature'] } as const;
const target = [{ id: 't1', what: { kind: 'object', filter: CREATURE } }] as const;

const instant = (name: string, oracleText: string, effect: object) =>
  singleFaceCard({
    name,
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText,
    spell: { targets: target, effect },
  } as never);

const suspectSpell = instant(SUSPECT, 'Suspect target creature.', {
  kind: 'suspect',
  objects: T1,
});
const suspectAll = instant(SUSPECT_ALL, 'Suspect target creature. Goad all suspected creatures.', {
  kind: 'sequence',
  effects: [
    { kind: 'suspect', objects: T1 },
    {
      kind: 'goad',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'], suspected: true },
      },
    },
  ],
});
const strip = instant(STRIP, 'Target creature loses all abilities until end of turn.', {
  kind: 'loseAllAbilities',
  objects: T1,
  duration: 'untilEndOfTurn',
});
const bounce = instant(BOUNCE, "Return target creature to its owner's hand.", {
  kind: 'moveToZone',
  objects: T1,
  to: 'hand',
});

/** Seat 0 holds the spells and Mountains; seats 1 and 2 each have Bears (`b1`, `b2`) and seat 0 has Bears (`mine`). It is seat 0's precombat main phase. */
function board(hand: readonly string[], seats: 3 | 4 = 3): ScenarioGame {
  const b = scenario({ seats })
    .define(suspectSpell)
    .define(suspectAll)
    .define(strip)
    .define(bounce);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library('Plains', 'Plains', 'Plains');
  b.seat(0)
    .hand(...hand)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .battlefield(BEARS, { label: 'mine' });
  b.seat(1).battlefield(BEARS, { label: 'b1' });
  b.seat(2).battlefield(BEARS, { label: 'b2' });
  if (seats === 4) b.seat(3).battlefield(BEARS, { label: 'b3' });
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

const viewOf = (g: ScenarioGame, label: string, seat: 0 | 1 | 2 = 0) =>
  getView(g.state, seat).battlefield.find((o) => o.id === g.id(label));

describe('CR 701.60a-c: "Suspect target creature."', () => {
  test('the creature becomes suspected: every player sees the designation, with menace', () => {
    const g = board([SUSPECT]);
    g.act(0).cast(SUSPECT, { targets: ['b1'], pay: true });
    g.passAll();
    for (const seat of [0, 1, 2] as const) {
      expect(viewOf(g, 'b1', seat)?.suspected).toBe(true);
      expect(viewOf(g, 'b1', seat)?.keywords).toContain('menace');
      // The restriction the AI and the interface read to know it can not block.
      expect(viewOf(g, 'b1', seat)?.restrictions).toContain('cantBlock');
    }
    expect(viewOf(g, 'b2')?.suspected).toBeUndefined();
    expect(viewOf(g, 'mine')?.suspected).toBeUndefined();
  });

  test('a suspected creature can not block, and an unsuspected one can (CR 701.60c, 509.1b)', () => {
    const g = board([SUSPECT]);
    g.act(0).cast(SUSPECT, { targets: ['b1'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { attack: false, block: false });
    // The suspected creature is the only one seat 1 has: nothing can block, so there is no declare blockers decision.
    expect(g.state.pending?.kind).not.toBe('declareBlockers');
  });

  test('control: without the spell the same creature can block', () => {
    const g = board([SUSPECT]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { attack: false, block: false });
    expect(g.state.pending?.kind).toBe('declareBlockers');
  });

  test('menace and can not block are not part of the printed abilities: it is a designation (CR 701.60b)', () => {
    const g = board([SUSPECT]);
    g.act(0).cast(SUSPECT, { targets: ['b1'], pay: true });
    g.passAll();
    const keywords = derive(g.state, g.object(g.id('b1'))).abilities.filter(
      (a) => a.kind === 'keyword',
    );
    expect(keywords).toEqual([{ kind: 'keyword', keyword: { kind: 'menace' } }]);
  });

  test('suspecting a suspected creature again changes nothing and is not a second designation (CR 701.60d)', () => {
    const g = board([SUSPECT, SUSPECT]);
    g.act(0).cast(`${SUSPECT}[0]`, { targets: ['b1'], pay: true });
    g.passAll();
    const first = g.object(g.id('b1')).suspected;
    expect(first).toBeDefined();
    g.act(0).cast(`${SUSPECT}[0]`, { targets: ['b1'], pay: true });
    g.passAll();
    expect(g.object(g.id('b1')).suspected).toBe(first);
  });

  test('a creature that loses all abilities loses menace and can not block but stays suspected (CR 613.1f)', () => {
    const g = board([SUSPECT, STRIP]);
    g.act(0).cast(SUSPECT, { targets: ['b1'], pay: true });
    g.passAll();
    g.act(0).cast(STRIP, { targets: ['b1'], pay: true });
    g.passAll();
    expect(viewOf(g, 'b1')?.suspected).toBe(true);
    expect(viewOf(g, 'b1')?.keywords ?? []).not.toContain('menace');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mine', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { attack: false, block: false });
    expect(g.state.pending?.kind).toBe('declareBlockers');
  });

  test('it stops being suspected when it leaves the battlefield: the card in the hand is a new object (CR 701.60a, 400.7)', () => {
    const g = board([SUSPECT, BOUNCE]);
    g.act(0).cast(SUSPECT, { targets: ['b1'], pay: true });
    g.passAll();
    expect(Object.values(g.state.objects).some((o) => o.suspected !== undefined)).toBe(true);
    g.act(0).cast(BOUNCE, { targets: ['b1'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    expect(Object.values(g.state.objects).some((o) => o.suspected !== undefined)).toBe(false);
  });
});

describe('"Suspect target creature. Goad all suspected creatures." (CR 701.60a, 701.15a)', () => {
  test('3 seats: the new suspect and the creatures suspected before it are all goaded by the caster', () => {
    const g = board([SUSPECT, SUSPECT_ALL]);
    g.act(0).cast(SUSPECT, { targets: ['b1'], pay: true });
    g.passAll();
    expect(viewOf(g, 'b1')?.goadedBy).toBeUndefined();
    g.act(0).cast(SUSPECT_ALL, { targets: ['b2'], pay: true });
    g.passAll();
    expect(viewOf(g, 'b1')?.goadedBy).toEqual([0]);
    expect(viewOf(g, 'b2')?.goadedBy).toEqual([0]);
    expect(viewOf(g, 'mine')?.goadedBy).toBeUndefined();
  });

  test('a creature that is not suspected is not goaded (the filter reads the designation)', () => {
    const g = board([SUSPECT_ALL]);
    g.act(0).cast(SUSPECT_ALL, { targets: ['b1'], pay: true });
    g.passAll();
    expect(viewOf(g, 'b1')?.goadedBy).toEqual([0]);
    expect(viewOf(g, 'b2')?.goadedBy).toBeUndefined();
  });

  test('4 seats: any opponent creature may be the suspect; the others are untouched', () => {
    for (const label of ['b1', 'b2', 'b3']) {
      const g = board([SUSPECT_ALL], 4);
      g.act(0).cast(SUSPECT_ALL, { targets: [label], pay: true });
      g.passAll();
      const goaded = getView(g.state, 0).battlefield.filter((o) => o.goadedBy !== undefined);
      expect(goaded.map((o) => o.id)).toEqual([g.id(label)]);
    }
  });
});
