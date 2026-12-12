// Science! (Fallout) deck, Overencumbered: the REAL Oracle text of the golden corpus goes through the grammar with no override and is played through applyAction with three seats.
// "Enchant opponent / When this Aura enters, enchanted opponent creates a Clue token, a Food token, and a Junk token. / At the beginning of combat on enchanted opponent's turn, that
// player may pay {1} for each artifact they control. If they don't, creatures can't attack this combat."
// Pins: CR 303.4m and 603.2b (the Aura enchants a player: its trigger is for the turn of that player only), CR 118.12a and 107.3 (pay or else: the player asked is the enchanted
// opponent, never the controller or another opponent; the count is worked out as they are asked), CR 118.3 (a cost that cannot be paid is not paid), CR 508.1a and 511.3 (no creature
// of any player can attack until the end of combat step ends). Rule numbers other than the ones the code already cites were not looked up (the CR text is not in this checkout).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const OVER = real('Overencumbered');
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 16 }, () => 'Plains');

/**
 * Seat 0 casts Overencumbered on seat 2 in its precombat main phase (seat 2 gets a Clue, a Food and a Junk token); seats 1 and 2 each have a creature; seat 2 has `lands` Plains. Turn
 * order is 0, 1, 2.
 */
function enchantingSeatTwo(lands: number): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(OVER)
    .seat(0)
    .library(...LIBRARY)
    .hand(OVER.name)
    .battlefield('Plains', 'Plains')
    .battlefield(BEARS, { label: 'mine' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'first' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(...Array.from({ length: lands }, () => 'Plains'))
    .battlefield(BEARS, { label: 'second' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(OVER.name, { targets: [{ player: 2 }], pay: true });
  g.passAll();
  return g;
}

const artifactsOf = (g: ScenarioGame, seat: 0 | 1 | 2): number =>
  ['Clue', 'Food', 'Junk'].reduce(
    (n, name) => n + g.find({ name, zone: 'battlefield', seat }).length,
    0,
  );

/** To the beginning of combat of the next turn of `seat` (the Aura triggers on the turn of seat 2 only); each turn passed on the way has no trigger of the Aura. */
function toCombatOf(g: ScenarioGame, seat: 0 | 1 | 2): void {
  for (
    let i = 0;
    i < 4 && !(g.state.turn.activeSeat === seat && g.state.turn.step === 'beginningOfCombat');
    i += 1
  ) {
    if (g.state.turn.step === 'beginningOfCombat' || g.state.turn.activeSeat !== seat) {
      g.advanceTo('end');
      g.expect.stack([]);
    }
    g.advanceTo('beginningOfCombat', { attack: false });
  }
  expect(g.state.turn.activeSeat).toBe(seat);
}

const toSeatTwoCombat = (g: ScenarioGame): void => toCombatOf(g, 2);

describe('Overencumbered: the Aura of an opponent', () => {
  test('is a valid card', () => {
    expect(validateCard(OVER)).toEqual([]);
  });

  test('the combat trigger lowers to a step of the enchanted player, with the count of their artifacts as {X}', () => {
    const combat = OVER.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'step',
    );
    expect(combat).toEqual({
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'enchantedPlayer' },
      effect: {
        kind: 'unlessPays',
        player: { kind: 'triggerPlayer' },
        cost: [{ kind: 'mana', symbols: ['X'] }],
        xIsCount: { types: ['artifact'], controller: 'you' },
        effect: {
          kind: 'restrictGroup',
          creatures: { types: ['creature'] },
          restriction: 'cantAttack',
          duration: 'thisCombat',
        },
      },
    });
  });

  test('the enchanted opponent, not the caster nor the other opponent, creates the three tokens', () => {
    const g = enchantingSeatTwo(3);
    expect(g.state.objects[g.id(OVER.name)]?.attachedToPlayer).toBe(2);
    expect(artifactsOf(g, 2)).toBe(3);
    expect(artifactsOf(g, 0)).toBe(0);
    expect(artifactsOf(g, 1)).toBe(0);
    g.expect.invariants();
  });

  test('on its turn the enchanted opponent is asked, and pays {1} for each of their three artifacts: creatures can attack', () => {
    const g = enchantingSeatTwo(3);
    toSeatTwoCombat(g);
    g.expect.stack([`${OVER.name} (ability)`]);
    g.passAll();
    const asked = g.state.pending;
    expect(asked?.kind).toBe('confirmOptional');
    g.act(2).accept();
    g.act(2).payAuto();
    g.expect.pool(2, {});
    g.passAll();
    g.expect.canAttack('second', true);
    g.expect.legal(2, { declareAttackers: [{ attacker: 'second', target: { player: 1 } }] });
  });

  test('they decline: no creature of any player can attack this combat', () => {
    const g = enchantingSeatTwo(3);
    toSeatTwoCombat(g);
    g.passAll();
    g.act(2).decline();
    g.passAll();
    g.expect.illegal(2, { declareAttackers: [{ attacker: 'second', target: { player: 0 } }] });
    g.expect.illegal(2, { declareAttackers: [{ attacker: 'second', target: { player: 1 } }] });
    // The restriction is a rule change of the combat, not a set fixed as it resolved.
    const group = g.state.continuousEffects.find((e) => e.change.kind === 'groupRestriction');
    expect(group?.objects).toEqual([]);
    expect(group?.until).toBe('endOfCombat');
  });

  test('with fewer lands than artifacts they cannot pay and are not asked: creatures can not attack', () => {
    const g = enchantingSeatTwo(2);
    toSeatTwoCombat(g);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.illegal(2, { declareAttackers: [{ attacker: 'second', target: { player: 1 } }] });
  });

  test('the ban ends with the combat: it is gone at the postcombat main phase', () => {
    const g = enchantingSeatTwo(3);
    toSeatTwoCombat(g);
    g.passAll();
    g.act(2).decline();
    g.passAll();
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'groupRestriction')).toBe(true);
    g.advanceTo('postcombatMain');
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'groupRestriction')).toBe(false);
  });

  test('the next turn of the enchanted opponent asks again; the turns of the others never do', () => {
    const g = enchantingSeatTwo(3);
    toSeatTwoCombat(g);
    g.passAll();
    g.act(2).decline();
    toCombatOf(g, 0);
    g.expect.stack([]);
    toCombatOf(g, 1);
    g.expect.stack([]);
    toCombatOf(g, 2);
    g.expect.stack([`${OVER.name} (ability)`]);
  });
});
