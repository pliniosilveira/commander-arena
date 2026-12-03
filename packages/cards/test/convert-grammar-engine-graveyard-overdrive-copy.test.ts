// The Graveyard Overdrive deck (issue 116), the copying group: the REAL Oracle text of Tempt with Mayhem (the golden corpus, taken from the issue) goes through the grammar as a card with no
// override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 101.4 (each opponent decides in turn
// order), 608.2d (the choice of each player), 707.10 (a copy is put onto the stack under the control of the player who copies, and is not cast) and 707.10c (the player who controls a copy chooses
// its new targets). Built for more than one opponent: played with three seats, an opponent who copies beside one who declines.
import { readFileSync } from 'node:fs';
import { type CardDefinition, type GameObject, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const mayhem = real('Tempt with Mayhem');
const magmarch = real('Exterminator Magmarch');
const BOLT = 'Lightning Bolt';
const ISLANDS = Array.from({ length: 10 }, () => 'Island');

describe('Tempt with Mayhem (CR 101.4, 608.2d, 707.10, 707.10c)', () => {
  test('the card is valid', () => {
    expect(validateCard(mayhem)).toEqual([]);
  });

  test('what the grammar writes: each opponent may copy it, then you copy it once plus once for each', () => {
    const [face] = mayhem.faces;
    expect(face?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'playersMay',
          players: { kind: 'eachOpponent' },
          runsAs: 'chooser',
          effect: { kind: 'copySpell', newTargets: 'may', copier: 'chooser' },
        },
        {
          kind: 'copySpell',
          newTargets: 'may',
          count: { kind: 'sum', of: [1, { kind: 'thisWay', what: 'playersAccepted' }] },
        },
      ],
    });
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(mayhem)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(BOLT, mayhem.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .seat(2)
      .life(20)
      .library(...ISLANDS)
      .at('precombatMain', { active: 0 })
      .build();

  const castAll = () => {
    const g = board();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(mayhem.name, { targets: [{ name: BOLT, zone: 'stack' }], pay: true });
    g.passAll();
    return g;
  };

  const copiesOf = (g: ReturnType<typeof board>): GameObject[] =>
    g.state.stack
      .map((id) => g.state.objects[id])
      .filter((o): o is GameObject => o?.copyOf !== undefined);

  test('each opponent is asked in turn order; a copy belongs to the opponent who accepted, and mine are one plus one', () => {
    const g = castAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.pending('confirmOptional', 2);
    // Nothing is copied until the last opponent has answered (CR 101.4).
    expect(copiesOf(g)).toHaveLength(0);
    g.act(2).decline();
    // The opponent who accepted chooses the new targets of their copy (CR 707.10c).
    g.expect.pending('targets', 1);
    expect(copiesOf(g)).toHaveLength(1);
    expect(copiesOf(g)[0]?.controller).toBe(1);
    g.act(1).chooseTargets({ player: 0 });
    // Then the controller copies it once plus once for the opponent who copied it, choosing new targets for each.
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    const copies = copiesOf(g);
    expect(copies.map((c) => c.controller)).toEqual([1, 0, 0]);
    // A copy is not cast: the original and the offer are the only spells cast this turn.
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(2);
    g.expect.invariants();
  });

  test('with no opponent copying, I copy it once', () => {
    const g = castAll();
    g.act(1).decline();
    g.act(2).decline();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    expect(copiesOf(g).map((c) => c.controller)).toEqual([0]);
    g.expect.invariants();
  });

  test('when both opponents copy it I make three copies', () => {
    const g = castAll();
    g.act(1).accept();
    g.act(2).accept();
    g.act(1).chooseTargets({ player: 0 });
    g.act(2).chooseTargets({ player: 0 });
    g.act(0).chooseTargets({ player: 2 });
    g.act(0).chooseTargets({ player: 2 });
    g.act(0).chooseTargets({ player: 2 });
    expect(copiesOf(g).map((c) => c.controller)).toEqual([1, 2, 0, 0, 0]);
    g.expect.invariants();
  });
});

describe('Exterminator Magmarch (CR 603.4, 707.10, 707.10e, 115.3)', () => {
  const BEARS = 'Grizzly Bears';
  const SPIDER = 'Giant Spider';

  test('the card is valid', () => {
    expect(validateCard(magmarch)).toEqual([]);
  });

  test('what the grammar writes: a cast trigger with an intervening "if" and a copy that targets the chosen permanent', () => {
    const [face] = magmarch.faces;
    expect(face?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          by: 'you',
          filter: { targetsOnly: { notTypes: ['land'], controller: 'opponent' } },
        },
        interveningIf: {
          kind: 'spellCouldTarget',
          spell: { kind: 'triggerSubject' },
          filter: { notTypes: ['land'], controller: 'opponent' },
          exceptTargetController: true,
        },
        effect: {
          kind: 'copySpell',
          spell: { kind: 'triggerSubject' },
          newTargets: 'no',
          chooseOne: { exceptTargetController: true },
        },
      },
      { kind: 'activated' },
    ]);
  });

  const board = (seats: 2 | 3) => {
    const b = scenario({ seats })
      .define(magmarch)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(BOLT)
      .battlefield(magmarch.name, 'Mountain')
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .battlefield(BEARS);
    return (
      seats === 3
        ? b
            .seat(2)
            .life(20)
            .library(...ISLANDS)
            .battlefield(SPIDER)
        : b
    )
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('with three seats it copies the spell for a permanent of the other opponent, and the copy targets it', () => {
    const g = board(3);
    g.act(0).cast(BOLT, { targets: [{ name: BEARS }], pay: true });
    // The trigger is on the stack above the spell (CR 603.4: the "if" was true as the spell was cast).
    expect(g.state.stack).toHaveLength(2);
    g.pass();
    g.pass();
    g.pass();
    // The only permanent of the other opponent that the spell could target is taken at once.
    const copy = g.state.stack
      .map((id) => g.state.objects[id])
      .find((o) => o?.copyOf !== undefined);
    expect(copy?.controller).toBe(0);
    const spider = g.find({ name: SPIDER, zone: 'battlefield' })[0];
    expect(copy?.stack?.chosenTargets).toMatchObject([{ kind: 'object', id: spider?.id }]);
    // The copy is not cast: only the original spell was.
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(1);
    g.passAll();
    // The copy resolves first (3 damage does not kill the Spider, which has 4 toughness), then the original kills the Bears.
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 2, count: 1 });
    g.expect.invariants();
  });

  test('with three seats and two permanents of the other opponent the controller chooses one', () => {
    const g = scenario({ seats: 3 })
      .define(magmarch)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(BOLT)
      .battlefield(magmarch.name, 'Mountain')
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .battlefield(BEARS)
      .seat(2)
      .life(20)
      .library(...ISLANDS)
      .battlefield(SPIDER, 'Raging Goblin')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ name: BEARS }], pay: true });
    g.pass();
    g.pass();
    g.pass();
    g.expect.pending('choosePermanent', 0);
    const goblin = g.find({ name: 'Raging Goblin', zone: 'battlefield' })[0];
    expect(goblin).toBeDefined();
    if (goblin === undefined) return;
    g.act(0).choosePermanents({ name: 'Raging Goblin', seat: 2 });
    const copy = g.state.stack
      .map((id) => g.state.objects[id])
      .find((o) => o?.copyOf !== undefined);
    expect(copy?.stack?.chosenTargets).toMatchObject([{ kind: 'object', id: goblin.id }]);
    g.expect.invariants();
  });

  test('a permanent of the same opponent, a land and a permanent the spell cannot target are not chosen', () => {
    const g = scenario({ seats: 3 })
      .define(magmarch)
      .seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(BOLT)
      .battlefield(magmarch.name, 'Mountain')
      .seat(1)
      .life(20)
      .library(...ISLANDS)
      .battlefield(BEARS, SPIDER)
      .seat(2)
      .life(20)
      .library(...ISLANDS)
      .battlefield('Forest')
      .at('precombatMain', { active: 0 })
      .build();
    // Another creature of the opponent who controls the target, and a land of the other one: nothing is left to copy for, so the ability does not trigger (CR 603.4).
    g.act(0).cast(BOLT, { targets: [{ name: BEARS }], pay: true });
    expect(g.state.stack).toHaveLength(1);
  });

  test('with two seats the "if" is never true: no opponent is another one', () => {
    const g = board(2);
    g.act(0).cast(BOLT, { targets: [{ name: BEARS }], pay: true });
    expect(g.state.stack).toHaveLength(1);
    g.expect.invariants();
  });
});
