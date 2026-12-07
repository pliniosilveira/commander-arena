// "You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy." (Wild Ricochet, issue 156): `chooseNewTargets` with
// `spell`, the one spell a target slot names, then `copySpell` of it. Pins CR 115.7d (new targets must be legal, a target may be left as it is), CR 608.2b (a spell that left the
// stack is not asked about), CR 707.10 and 707.10c (the copy has the targets the spell has by then, and its controller may choose new ones), CR 101.4 (three seats).
// SYNTHETIC card (src/cards/fixtures are not used: the card is defined here).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { targetsDecision } from './pending-helpers';

const RICOCHET = 'SYNTHETIC Ricochet Spell'; // {2}{R}{R} instant
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 8 }, () => 'Plains');
const T1 = { kind: 'target', id: 't1' } as const;

const ricochet = singleFace({
  name: RICOCHET,
  manaCost: ['2', 'R', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    'SYNTHETIC: You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy.',
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: {
            stackKind: 'spell',
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'chooseNewTargets', spell: T1 },
        { kind: 'copySpell', spell: T1, newTargets: 'may' },
      ],
    },
  },
});

function game() {
  return scenario({ seats: 3 })
    .seat(0)
    .define(ricochet)
    .library(...FILLER)
    .hand(BOLT, RICOCHET)
    .battlefield('Mountain', { count: 6 })
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .build();
}

describe('the card is valid', () => {
  test('validateCard accepts chooseNewTargets with a target spell', () => {
    expect(validateCard(ricochet)).toEqual([]);
  });
});

describe('new targets for the target spell, then a copy (CR 115.7d, 707.10c)', () => {
  test('the spell is retargeted first; the copy has the new target and may be retargeted again', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(RICOCHET, { targets: [BOLT], pay: true });
    g.passAll();
    const first = targetsDecision(g);
    expect(first.forCopy).toBe(true);
    expect(first.subject).toBe(g.id({ name: BOLT, zone: 'stack' }));
    g.act(0).chooseTargets({ player: 2 });
    // the copy now asks for its own targets, starting from the new ones
    const second = targetsDecision(g);
    expect(second.forCopy).toBe(true);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('keeping the targets for both leaves the spell and its copy aimed at the same player', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(RICOCHET, { targets: [BOLT], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.life(2, 40);
  });

  test('the target spell was countered before the effect resolves: nothing is asked and nothing is copied (CR 608.2b)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(ricochet)
      .library(...FILLER)
      .hand(BOLT, RICOCHET)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .library(...FILLER)
      .hand('Counterspell')
      .battlefield('Island', { count: 2 })
      .seat(2)
      .library(...FILLER)
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.act(0).cast(RICOCHET, { targets: [BOLT], pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { targets: [BOLT], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(g.state.stack).toHaveLength(0);
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});
