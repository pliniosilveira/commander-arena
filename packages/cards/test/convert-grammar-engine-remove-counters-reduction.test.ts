// Hierophant Bio-Titan (Tyranid Swarm deck): "Frenzied Metabolism — As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This
// spell costs {2} less to cast for each counter removed this way.", with the Oracle text as the deck-support issue gave it. The card goes through the grammar with no override, is defined in an
// engine scenario and is played through applyAction. Pins: CR 118.8 and 601.2b (an optional additional cost), CR 601.2f (the reduction takes generic mana only), CR 122.1 (counters), the Scryfall
// ruling of 2022-10-07 (the cost can't go below {G}{G}; any number of counters may be removed even if they won't reduce the cost any further).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const NAME = 'Hierophant Bio-Titan';
const TEXT =
  'Frenzied Metabolism — As an additional cost to cast this spell, you may remove any number of +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way.\nReach, vigilance, ward {2}\nTitanic — This creature can’t be blocked by creatures with power 2 or less.';
const card = parsed(NAME, 'Creature — Tyranid', TEXT, {
  manaCost: '{10}{G}{G}',
  power: '12',
  toughness: '12',
});
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

describe(NAME, () => {
  test('the AST is the engine shape', () => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.additionalCosts).toEqual([
      {
        kind: 'removeCountersReduction',
        counter: '+1/+1',
        among: expect.objectContaining({ types: ['creature'], controller: 'you' }),
        reduction: 2,
      },
    ]);
  });

  const start = (lands: number, bears: number, opponentBears = 0) =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .hand(NAME)
      .library(...LIBRARY)
      .battlefield(...Array.from({ length: lands }, () => 'Forest'))
      .battlefield('Grizzly Bears', { label: 'mine', counters: { '+1/+1': bears } })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'theirs', counters: { '+1/+1': opponentBears } })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const tapped = (g: ReturnType<typeof start>) =>
    Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.tapped).length;

  test('five counters take {10} off: the creature costs {G}{G}', () => {
    const g = start(2, 5);
    g.act(0).cast(NAME);
    // Only one number leaves the cost payable, so nothing is asked and the counters come off.
    g.expect.counters('mine', {});
    g.act(0).payAuto();
    expect(tapped(g)).toBe(2);
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('more counters than the reduction can use may come off, and the cost stays {G}{G}', () => {
    const g = start(2, 7);
    const cast = g.act(0).cast(NAME);
    cast.x(7);
    g.expect.counters('mine', {});
    g.act(0).payAuto();
    expect(tapped(g)).toBe(2);
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
  });

  test('the opponents’ counters at a table of three are not removed and do not make the cost payable', () => {
    // Own counters alone ({4}{G}{G} is six mana) are not enough for two lands, and the nine counters of the opponent do not count.
    const g = start(2, 3, 9);
    expect(() => g.act(0).cast(NAME)).toThrow();
    g.expect.counters('theirs', { '+1/+1': 9 });
    const h = start(6, 3, 9);
    h.act(0).cast(NAME);
    h.expect.counters('theirs', { '+1/+1': 9 });
    h.expect.counters('mine', {});
    h.expect.pending('payMana', 0);
  });
});

describe('what is not read', () => {
  test('fewer counters named than "any number" is left unsupported, not guessed', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Metabolism',
        typeLine: 'Creature — Tyranid',
        manaCost: '{10}{G}{G}',
        power: '12',
        toughness: '12',
        oracleText:
          'As an additional cost to cast this spell, you may remove two +1/+1 counters from among creatures you control. This spell costs {2} less to cast for each counter removed this way.',
      }),
    );
    expect(imported.support.status).not.toBe('supported');
  });
});
