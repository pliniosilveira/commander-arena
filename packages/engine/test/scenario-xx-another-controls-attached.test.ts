// "As long as another player controls enchanted creature, it can't attack or block. Otherwise, this Aura has umbra armor." (Dog Umbra, CR 611.3a, 508.1a, 509.1a, 702.89a, 613.1f):
// two static abilities of the Aura with opposite conditions, both read from who controls the creature it enchants (`objectMatches` of `attached` with `controller: 'you'`, read for the
// Aura's controller through `controllerOf`, so another player is any other seat at a table of three). The restrictions are given to the enchanted creature; Umbra armor the Aura gives
// itself (`grantAbility` of the replacement `umbraArmor` to `this`). The Aura is a SYNTHETIC card defined here; Grizzly Bears, Murder and Lightning Bolt are fixtures of real cards.
import { describe, expect, test } from 'vitest';
import type { Condition } from '../src/ast/types';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const UMBRA = 'SYNTHETIC Guard Umbra';
const BEARS = 'Grizzly Bears';
const MURDER = 'Murder';
const LIBRARY = ['Island', 'Island', 'Island'] as const;

const yours: Condition = {
  kind: 'objectMatches',
  of: { kind: 'attached' },
  filter: { types: ['creature'], controller: 'you' },
};

const umbra = (subject: 'this' | 'attached' = 'this'): CardDefinition =>
  singleFaceCard({
    name: UMBRA,
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: '',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'flash' } },
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
      {
        kind: 'static',
        static: { kind: 'restriction', subject: { kind: 'attached' }, restriction: 'cantAttack' },
        condition: { kind: 'not', term: yours },
      },
      {
        kind: 'static',
        static: { kind: 'restriction', subject: { kind: 'attached' }, restriction: 'cantBlock' },
        condition: { kind: 'not', term: yours },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: { kind: subject },
          ability: { kind: 'replacement', replacement: { kind: 'umbraArmor' } },
        },
        condition: yours,
      },
    ],
  });

/** Three seats. The Aura's controller is seat 0; the Bears are `owner`'s and the Aura enchants them. Seat `owner` is active in its main phase; seat 2 holds Murder. */
function table(owner: 0 | 1) {
  const s = scenario({ seats: 3 }).define(umbra());
  s.seat(owner).battlefield(BEARS, { label: 'host' }).battlefield('Llanowar Elves');
  s.seat(0)
    .battlefield(UMBRA, { attachedTo: 'host' })
    .library(...LIBRARY);
  if (owner !== 0) s.seat(owner).library(...LIBRARY);
  s.seat(owner === 1 ? 2 : 1)
    .battlefield(BEARS)
    .library(...LIBRARY);
  s.seat(2)
    .battlefield('Swamp', 'Swamp', 'Swamp')
    .hand(MURDER)
    .library(...LIBRARY);
  return s.at('precombatMain', { active: owner }).build();
}

describe('as long as another player controls enchanted creature (CR 611.3a)', () => {
  test('the card is valid; umbra armor given to the creature it enchants is not', () => {
    expect(validateCard(umbra())).toEqual([]);
    expect(validateCard(umbra('attached')).length).toBeGreaterThan(0);
  });

  test("on a creature of another player: it can't attack, and the Aura has no umbra armor, so Murder destroys it", () => {
    const g = table(1);
    g.advanceTo('declareAttackers');
    expect(g.act(1).try.declareAttackers([{ attacker: 'host', target: { player: 2 } }]).ok).toBe(
      false,
    );
    expect(
      g.act(1).try.declareAttackers([{ attacker: 'Llanowar Elves', target: { player: 2 } }]).ok,
    ).toBe(true);
    g.advanceTo('declareBlockers', { block: false });
    g.act(2).declareBlockers([]);
    g.advanceTo('postcombatMain');
    g.pass(1);
    g.act(2).cast(MURDER, { targets: ['host'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test("on a creature of another player: it can't block", () => {
    const g = scenario({ seats: 3 })
      .define(umbra())
      .seat(0)
      .battlefield(UMBRA, { attachedTo: 'mine' })
      .library(...LIBRARY)
      .seat(1)
      .battlefield(BEARS, { label: 'mine' })
      .library(...LIBRARY)
      .seat(2)
      .battlefield(BEARS, { label: 'attacker' })
      .library(...LIBRARY)
      .at('precombatMain', { active: 2 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(2).declareAttackers([{ attacker: 'attacker', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { block: false });
    expect(g.act(1).try.declareBlockers([{ blocker: 'mine', attacker: 'attacker' }]).ok).toBe(
      false,
    );
  });

  test('otherwise: the creature attacks, and umbra armor saves it from Murder while the Aura is destroyed', () => {
    const g = table(0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'host', target: { player: 1 } }]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([]);
    g.advanceTo('postcombatMain');
    g.pass(0);
    g.pass(1);
    g.act(2).cast(MURDER, { targets: ['host'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(UMBRA, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
