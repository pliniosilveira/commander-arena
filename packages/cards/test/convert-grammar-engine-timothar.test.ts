// The Blood Rites deck (issue 135): Timothar, Baron of Bats. The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through
// applyAction in an engine scenario.
// Pins: CR 118.3 (a payment that cannot be made is not offered), CR 400.7 (a card that left exile is a new object: the Bat's ability returns nothing), CR 608.2c (the sacrifice happens even
// when nothing returns), CR 603.10a (a death trigger looks back; a Vampire of another owner goes to its owner's graveyard), CR 110.2a (the card returns under the control of the player
// performing the effect, the Bat's controller), CR 111.2 (a token), CR 707.2 (a copy of the Bat has no granted ability).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const timothar = real('Timothar, Baron of Bats');
const TIMOTHAR = timothar.name;
const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{B}' });
const BOLT = parsed('SYNTHETIC Zap', 'Instant', 'Destroy target creature.', { manaCost: '{B}' });
const VAMP = parsed('SYNTHETIC Vamp', 'Creature — Vampire', '', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
});
const VAMP_TWO = parsed('SYNTHETIC Vamp Two', 'Creature — Vampire', '', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
});
const V1 = VAMP.name;
const V2 = VAMP_TWO.name;
const BEAR = parsed('SYNTHETIC Beast', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
/** SYNTHETIC: "Return each card in <zone> to its owner's hand." (a hand-written spell: the card leaves the zone, so it is a new object, CR 400.7). */
const bouncer = (name: string, zone: 'exile' | 'graveyard'): CardDefinition => {
  const base = parsed(name, 'Instant', 'Draw a card.', { manaCost: '{B}' });
  const [face] = base.faces;
  if (face === undefined) throw new Error('no face');
  return {
    ...base,
    faces: [
      {
        ...face,
        spell: {
          effect: { kind: 'moveToZone', objects: { kind: 'each', filter: { zone } }, to: 'hand' },
        },
      },
    ],
  };
};
const RESCUE = bouncer('SYNTHETIC Rescue', 'exile');
const GRAVE_BOUNCE = bouncer('SYNTHETIC Grave Bounce', 'graveyard');
const CLONE = parsed(
  'SYNTHETIC Copier',
  'Instant',
  'Create a token that’s a copy of target creature you control.',
  { manaCost: '{B}' },
);

const define = (b: ReturnType<typeof scenario>, ...cards: CardDefinition[]) => {
  let out = b;
  for (const c of cards) out = out.define(c);
  return out;
};

describe('Timothar, Baron of Bats', () => {
  test('it is valid and supported', () => {
    expect(validateCard(timothar)).toEqual([]);
  });

  // Seat 0 controls Timothar, a Vampire and lands; the Vampire dies to a spell of seat 0.
  const board = (seats: 2 | 3 = 2, vampireOwner: 0 | 1 = 0) => {
    let b = define(
      scenario({ seats }),
      timothar,
      KILL,
      BOLT,
      RESCUE,
      GRAVE_BOUNCE,
      VAMP,
      VAMP_TWO,
      BEAR,
      CLONE,
    )
      .seat(0)
      .battlefield(TIMOTHAR)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
      .hand(KILL.name, BOLT.name, RESCUE.name, CLONE.name, GRAVE_BOUNCE.name)
      .library('Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest', 'Forest', 'Forest');
    if (vampireOwner === 0) {
      b = b.seat(0).battlefield(VAMP.name).battlefield(VAMP_TWO.name);
    } else {
      b = b
        .seat(1)
        .battlefield(VAMP.name, { controller: 0 })
        .battlefield(VAMP_TWO.name, { controller: 0 });
    }
    if (seats === 3) b = b.seat(2).library('Forest', 'Forest', 'Forest', 'Forest');
    return b.at('precombatMain', { active: 0 }).build();
  };
  type Board = ReturnType<typeof board>;
  const bats = (g: Board) => g.find({ name: 'Bat', zone: 'battlefield' });

  /** Seat 0 kills the Vampire labelled `who` and answers the offer. */
  const kill = (g: Board, spell: string, who: string, pay: boolean) => {
    g.act(0).cast(spell, { targets: [who], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    if (pay) g.act(0).accept().payAuto();
    else g.act(0).decline();
    g.passAll();
  };

  test('paying exiles the Vampire and creates a 1/1 black flying Bat', () => {
    const g = board();
    kill(g, KILL.name, V1, true);
    g.expect.zone(V1, 'exile');
    expect(bats(g)).toHaveLength(1);
    expect(bats(g)[0]?.token).not.toBeNull();
    g.expect.pt('Bat', 1, 1);
    g.expect.derived('Bat', { colors: ['B'], keywords: ['flying'] });
    g.expect.invariants();
  });

  test('declining leaves the Vampire in the graveyard and creates no Bat', () => {
    const g = board();
    kill(g, KILL.name, V1, false);
    g.expect.zone(V1, 'graveyard');
    expect(bats(g)).toHaveLength(0);
    g.expect.invariants();
  });

  test('the Bat dealing combat damage to a player is sacrificed and the card returns tapped', () => {
    const g = board();
    kill(g, KILL.name, V1, true);
    const bat = bats(g)[0];
    expect(bat).toBeDefined();
    g.advanceTo('declareAttackers', { turn: 5 });
    g.act(0).attack(bat?.id ?? '', { player: 1 });
    g.advanceTo('postcombatMain', { turn: 5 });
    g.passAll();
    expect(bats(g)).toHaveLength(0);
    g.expect.zone(V1, 'battlefield');
    g.expect.tapped(V1, true);
    g.expect.life(1, 39);
    g.expect.invariants();
  });

  test('a card that cannot be exiled any more is not offered: no payment, no Bat', () => {
    const g = board();
    g.act(0).cast(KILL.name, { targets: [V1], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    // Timothar's trigger is on the stack; the dead Vampire goes back to its owner's hand first (CR 400.7: a new object).
    g.expect.stack(['Timothar, Baron of Bats (ability)']);
    g.act(0).cast(GRAVE_BOUNCE.name, { pay: true });
    g.passAll();
    g.expect.zone(V1, 'hand');
    expect(bats(g)).toHaveLength(0);
    g.expect.noObject(V1, { zone: 'exile' });
    g.expect.invariants();
  });

  test('the Bat dying first leaves the card in exile', () => {
    const g = board();
    kill(g, KILL.name, V1, true);
    const bat = bats(g)[0];
    g.act(0).cast(BOLT.name, { targets: [bat?.id ?? ''], pay: true });
    g.passAll();
    expect(bats(g)).toHaveLength(0);
    g.expect.zone(V1, 'exile');
    g.expect.invariants();
  });

  test('the card leaving exile before the trigger resolves: the Bat is still sacrificed, nothing returns', () => {
    const g = board();
    kill(g, KILL.name, V1, true);
    const bat = bats(g)[0];
    g.advanceTo('declareAttackers', { turn: 5 });
    g.act(0).attack(bat?.id ?? '', { player: 1 });
    g.advanceTo('combatDamage', { turn: 5 });
    // The Bat's trigger waits on the stack; the card is put back into its owner's hand first, so it is a new object (CR 400.7).
    g.expect.stack(['Bat (ability)']);
    g.act(0).cast(RESCUE.name, { pay: true });
    g.passAll();
    expect(bats(g)).toHaveLength(0);
    g.expect.zone(V1, 'hand');
    g.expect.noObject(V1, { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('a copy of the Bat has no granted ability: its combat damage returns nothing', () => {
    const g = board();
    kill(g, KILL.name, V1, true);
    g.act(0).cast(CLONE.name, { targets: [bats(g)[0]?.id ?? ''], pay: true });
    g.passAll();
    expect(bats(g)).toHaveLength(2);
    const copy = bats(g)[1];
    g.advanceTo('declareAttackers', { turn: 5 });
    g.act(0).attack(copy?.id ?? '', { player: 1 });
    g.advanceTo('postcombatMain', { turn: 5 });
    g.passAll();
    expect(bats(g)).toHaveLength(2);
    g.expect.zone(V1, 'exile');
    g.expect.life(1, 39);
    g.expect.invariants();
  });

  const twoBats = () => {
    const g = board();
    kill(g, KILL.name, V1, true);
    g.act(0).cast(BOLT.name, { targets: [V2], pay: true });
    g.passAll();
    g.act(0).accept().payAuto();
    g.passAll();
    expect(bats(g)).toHaveLength(2);
    g.expect.zone(V1, 'exile');
    g.expect.zone(V2, 'exile');
    return g;
  };

  test('two Bats each return only the card their own resolution exiled (the second Bat)', () => {
    const g = twoBats();
    g.advanceTo('declareAttackers', { turn: 5 });
    g.act(0).attack(bats(g)[1]?.id ?? '', { player: 1 });
    g.advanceTo('postcombatMain', { turn: 5 });
    g.passAll();
    expect(bats(g)).toHaveLength(1);
    g.expect.zone(V2, 'battlefield');
    g.expect.zone(V1, 'exile');
    g.expect.invariants();
  });

  test('two Bats each return only the card their own resolution exiled (the first Bat)', () => {
    const g = twoBats();
    g.advanceTo('declareAttackers', { turn: 5 });
    g.act(0).attack(bats(g)[0]?.id ?? '', { player: 1 });
    g.advanceTo('postcombatMain', { turn: 5 });
    g.passAll();
    expect(bats(g)).toHaveLength(1);
    g.expect.zone(V1, 'battlefield');
    g.expect.zone(V2, 'exile');
    g.expect.invariants();
  });

  test('both Bats attacking return both cards', () => {
    const g = twoBats();
    g.advanceTo('declareAttackers', { turn: 5 });
    g.act(0).attack(
      bats(g).map((b) => b.id),
      { player: 1 },
    );
    g.advanceTo('combatDamage', { turn: 5 });
    g.act(0).orderTriggers(0, 1);
    g.advanceTo('postcombatMain', { turn: 5 });
    g.passAll();
    expect(bats(g)).toHaveLength(0);
    g.expect.zone(V1, 'battlefield');
    g.expect.zone(V2, 'battlefield');
    g.expect.invariants();
  });

  test('a Vampire of another owner that you control: exiled from its owner’s graveyard, returned under your control (three seats)', () => {
    const g = board(3, 1);
    g.act(0).cast(KILL.name, { targets: [V1], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept().payAuto();
    g.passAll();
    g.expect.zone(V1, 'exile', { seat: 1 });
    expect(bats(g)).toHaveLength(1);
    expect(bats(g)[0]?.controller).toBe(0);
    // seat 0's next turn with three seats is turn 6: the Bat hits seat 2.
    g.advanceTo('declareAttackers', { turn: 6 });
    g.act(0).attack(bats(g)[0]?.id ?? '', { player: 2 });
    g.advanceTo('postcombatMain', { turn: 6 });
    g.passAll();
    expect(bats(g)).toHaveLength(0);
    g.expect.zone(V1, 'battlefield');
    g.expect.tapped(V1, true);
    expect(g.find({ name: V1, zone: 'battlefield' })[0]?.controller).toBe(0);
    g.expect.life(2, 39);
    g.expect.life(1, 40);
    g.expect.invariants();
  });
});
