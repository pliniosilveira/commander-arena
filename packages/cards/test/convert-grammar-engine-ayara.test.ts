// Ayara deck (issue 1143): Cult Conscript, "{1}{B}: Return this card from your graveyard to the battlefield. Activate only if a non-Skeleton creature died under your control
// this turn." The restriction is the engine's `diedThisTurn` amount with `notSubtype`, read from the turn's history (CR 700.4: dies; CR 205.3: the creature type the permanent had as
// it left the battlefield; CR 602.5b: an activation restriction). Run through applyAction, with three seats where an opponent's creature matters. The skeleton and the bear are
// SYNTHETIC (named so); Cult Conscript is the real card of the golden corpus.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const CONSCRIPT = real('Cult Conscript');
const SKELETON = parsed('SYNTHETIC Skeleton Soldier', 'Creature — Skeleton Soldier', '', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
});
const BEAR = parsed('SYNTHETIC Ayara Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const MURDER = 'Murder';

/** Seat 0 holds Murder and Cult Conscript in the graveyard, with mana for both; `victim` is on the battlefield of `owner`. */
function game(victim: CardDefinition, owner: 0 | 1) {
  const b = scenario({ seats: 3 })
    .define(CONSCRIPT)
    .define(SKELETON)
    .define(BEAR)
    .seat(0)
    .hand(MURDER)
    .graveyard(CONSCRIPT.name)
    .battlefield('Swamp', { count: 5 });
  if (owner === 0) b.battlefield(victim.name);
  b.seat(1);
  if (owner === 1) b.battlefield(victim.name);
  return b.seat(2).at('precombatMain', { active: 0 }).build();
}

function murder(g: ReturnType<typeof game>, victim: CardDefinition, seat: 0 | 1) {
  g.act(0).cast(MURDER, { targets: [{ name: victim.name, seat }], pay: true });
  g.passAll();
  g.expect.zone(victim.name, 'graveyard', { seat });
}

describe('the lowering of "Activate only if a non-Skeleton creature died under your control this turn"', () => {
  test('is a history count of creatures without the subtype that died under the controller', () => {
    const activated = CONSCRIPT.faces[0]?.abilities?.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      functionsIn: 'graveyard',
      activateOnlyIf: {
        kind: 'amountIs',
        amount: {
          kind: 'diedThisTurn',
          controller: 'you',
          types: ['creature'],
          notSubtype: 'Skeleton',
        },
        compare: { cmp: 'atLeast', value: 1 },
      },
    });
  });
});

describe('validateCard and notSubtype', () => {
  const withAmount = (extra: Record<string, unknown>): readonly string[] =>
    validateCard(
      JSON.parse(
        JSON.stringify(CONSCRIPT).replace(
          '"notSubtype":"Skeleton"',
          JSON.stringify(extra).slice(1, -1),
        ),
      ) as CardDefinition,
    ).map((i) => i.path);

  test('accepts the card as imported, and refuses an empty name, a subtype asked for too, or the permanents that left', () => {
    expect(validateCard(CONSCRIPT)).toEqual([]);
    expect(withAmount({ notSubtype: '' }).some((p) => p.endsWith('notSubtype'))).toBe(true);
    expect(
      withAmount({ notSubtype: 'Skeleton', subtype: 'Zombie' }).some((p) =>
        p.endsWith('notSubtype'),
      ),
    ).toBe(true);
    expect(
      withAmount({ notSubtype: 'Skeleton', leftBattlefield: true }).some((p) =>
        p.endsWith('notSubtype'),
      ),
    ).toBe(true);
  });
});

describe('Cult Conscript (CR 700.4, 205.3, 602.5b)', () => {
  test('no creature died: it cannot be activated from the graveyard', () => {
    const g = game(BEAR, 0);
    g.expect.illegal(0, { activate: CONSCRIPT.name });
  });

  test('after a non-Skeleton creature of yours died, it returns to the battlefield tapped', () => {
    const g = game(BEAR, 0);
    murder(g, BEAR, 0);
    g.expect.legal(0, { activate: CONSCRIPT.name });
    g.act(0).activate(CONSCRIPT.name, { pay: true });
    g.passAll();
    g.expect.zone(CONSCRIPT.name, 'battlefield', { seat: 0 });
    g.expect.tapped(CONSCRIPT.name, true);
    g.expect.invariants();
  });

  test('a Skeleton of yours that died does not allow it', () => {
    const g = game(SKELETON, 0);
    murder(g, SKELETON, 0);
    g.expect.illegal(0, { activate: CONSCRIPT.name });
  });

  test("an opponent's creature that died does not allow it", () => {
    const g = game(BEAR, 1);
    murder(g, BEAR, 1);
    g.expect.illegal(0, { activate: CONSCRIPT.name });
  });
});
