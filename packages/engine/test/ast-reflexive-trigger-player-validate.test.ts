// CR 603.12, 608.2h: a reflexive ability ("When you do, that player ...") reads the player of the event of the ability that created it (`rules/may-effects.ts` carries
// `triggerPlayer` into it), so a selector of that player is valid in its effect exactly where it is valid in the creating ability. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Effect, Trigger } from '../src/index';
import { validateCard } from '../src/index';

const card = (trigger: Trigger) =>
  singleFace({
    name: 'SYNTHETIC Reflexive That Player',
    manaCost: ['B'],
    types: ['creature'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 2,
    toughness: 2,
    oracleText: 'test',
    abilities: [
      {
        kind: 'triggered',
        trigger,
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'may', effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
            {
              kind: 'reflexive',
              effect: { kind: 'loseLife', player: { kind: 'triggerPlayer' }, amount: 2 },
            },
          ],
        } satisfies Effect,
      },
    ],
  });

describe('"that player" in a reflexive ability', () => {
  test('valid after a trigger about a player', () => {
    expect(
      validateCard(card({ kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' })),
    ).toEqual([]);
  });

  test('still refused after a trigger with no player', () => {
    const issues = validateCard(card({ kind: 'entersBattlefield', what: { kind: 'this' } }));
    expect(issues.map((i) => i.message).join()).toContain(
      "'triggerPlayer' needs a triggered ability",
    );
  });
});
