// Blunder suite (issue 1069), a pump that also gives the creature an ability about damage: "target creature gets +3/+3 and
// gains trample and "Whenever this creature deals combat damage to a player, draw that many cards."" helps its target. The word
// "damage" in the ability is what the creature does, not what is done to it, so the spell is for the agent's own creature and
// waits in the hand when the agent has none.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { helpsItsTarget } from '../../src/casual-helpful';
import { blunderAgent, nameOf, playUntilPass } from './drive';

const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = { count: 10 } as const;
const T1 = { kind: 'target', id: 't1' } as const;

/** SYNTHETIC: a sorcery like Hunter's Prowess, for {1}{G}. */
const HUNT: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Hunting Call',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Hunting Call',
      manaCost: ['1', 'G'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        'Until end of turn, target creature gets +3/+3 and gains trample and "Whenever this creature deals combat damage to a player, draw that many cards."',
      abilities: [],
      spell: {
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'modifyPt', objects: T1, power: 3, toughness: 3, duration: 'untilEndOfTurn' },
            {
              kind: 'grantKeyword',
              objects: T1,
              keyword: { kind: 'trample' },
              duration: 'untilEndOfTurn',
            },
            {
              kind: 'grantAbility',
              objects: T1,
              abilities: [
                {
                  kind: 'triggered',
                  trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
                  effect: {
                    kind: 'draw',
                    player: { kind: 'you' },
                    count: { kind: 'triggerDamage' },
                  },
                },
              ],
              duration: 'untilEndOfTurn',
            },
          ],
        },
      },
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

function board(
  mine: string[],
  theirs: string[],
  step: 'precombatMain' | 'postcombatMain' = 'precombatMain',
  lands = 0,
): ScenarioGame {
  return scenario()
    .define(HUNT)
    .seat(0)
    .hand(HUNT.name, ...Array<string>(lands).fill('Plains'))
    .battlefield('Forest', 'Forest', ...mine)
    .landsPlayed(1)
    .library('Island', LIBRARY)
    .seat(1)
    .battlefield(...theirs)
    .library('Island', LIBRARY)
    .at(step, { active: 0 })
    .build();
}

describe('a pump that gives a combat damage ability', () => {
  test("with no creature of its own, it is not cast on the opponent's", async () => {
    // It once gave the opponent's best creature +3/+3 and trample (issue 1069). The card is worth keeping for a creature of its own,
    // even with a full hand: one of the spare lands is the card to discard.
    const g = board([], [ANGEL], 'postcombatMain', 7);
    const { cast } = await playUntilPass(g, 0, blunderAgent());
    expect(cast).toEqual([]);
  });

  test('with a creature of its own, that creature gets it', async () => {
    const g = board([BEARS], [ANGEL]);
    g.act(0).cast(HUNT.name);
    const { actions } = await playUntilPass(g, 0, blunderAgent(), 1);
    const [first] = actions;
    if (first?.kind !== 'chooseTargets') throw new Error(`expected targets, got ${first?.kind}`);
    expect(first.targets.map((t) => (t.kind === 'object' ? nameOf(g, t.id) : t.seat))).toEqual([
      BEARS,
    ]);
  });

  test('damage done to the target, or an ability that hurts its owner, still reads as hostile', () => {
    // SYNTHETIC texts.
    expect(
      helpsItsTarget(
        'Target creature gets +1/+1 until end of turn. SYNTHETIC deals 3 damage to it.',
      ),
    ).toBe(false);
    expect(
      helpsItsTarget(
        'Target creature gains trample and "When this creature deals damage, sacrifice it and it deals 2 damage to you."',
      ),
    ).toBe(false);
  });
});
