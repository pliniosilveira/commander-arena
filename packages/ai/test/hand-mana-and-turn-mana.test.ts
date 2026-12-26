// The computer players and two mana cards: a mana ability that discards the hand (Lion's Eye Diamond's shape) is never activated, and the instant that makes every Island give one more
// blue (High Tide's shape) is cast only when that mana pays for a spell the agent cannot pay otherwise. The cards are SYNTHETIC.
import { type Action, type CardDefinition, fixtureCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const BASE = fixtureCard('Divination');
const printed = BASE.faces[0];
if (printed === undefined || printed.spell === undefined) throw new Error('no spell');
const { spell: SPELL, ...face } = printed;

const DIAMOND: CardDefinition = {
  ...BASE,
  name: 'SYNTHETIC Hand Gem',
  faces: [
    {
      ...face,
      name: 'SYNTHETIC Hand Gem',
      manaCost: ['0'],
      types: ['artifact'],
      colors: [],
      spell: null,
      oracleText:
        'Discard your hand, Sacrifice this artifact: Add three mana of any one color. Activate only as an instant.',
      abilities: [
        {
          kind: 'mana',
          cost: [
            { kind: 'discard', count: 0, hand: true },
            { kind: 'sacrifice', what: { kind: 'this' } },
          ],
          production: { kind: 'anyColor', count: 3 },
          asInstant: true,
        },
      ],
    },
  ],
};
const TIDE: CardDefinition = {
  ...BASE,
  name: 'SYNTHETIC Rising Water',
  faces: [
    {
      ...face,
      name: 'SYNTHETIC Rising Water',
      manaCost: ['U'],
      types: ['instant'],
      oracleText:
        'Until end of turn, whenever a player taps an Island for mana, that player adds an additional {U}.',
      spell: { effect: { kind: 'turnManaTrigger', what: { subtypes: ['Island'] }, mana: ['U'] } },
    },
  ],
};

// {4}{U}: more than four Islands make without the instant.
const BIG: CardDefinition = {
  ...BASE,
  name: 'SYNTHETIC Deep Study',
  faces: [{ ...face, name: 'SYNTHETIC Deep Study', manaCost: ['4', 'U'], spell: SPELL }],
};

const AGENTS: readonly (() => Agent)[] = [
  () => new CasualAgent({ seed: 1 }),
  () => new HeuristicAgent({ seed: 1 }),
  () => new RandomLegalAgent({ seed: 1 }),
];

async function answer(g: ScenarioGame, make: () => Agent): Promise<Action> {
  const decision = g.state.pending;
  if (decision === null) throw new Error('nothing is pending');
  const view = g.view(decision.seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return make().decide(view, view.pending, CTX);
}

const library = Array.from({ length: 8 }, () => 'Island');

describe('a mana ability that discards the hand', () => {
  test('no computer player activates it', async () => {
    const g = scenario()
      .define(DIAMOND)
      .seat(0)
      .hand('Divination')
      .battlefield(DIAMOND.name)
      .library(...library)
      .seat(1)
      .library(...library)
      .at('precombatMain', { active: 0 })
      .build();
    for (const make of AGENTS) {
      for (let seed = 0; seed < 12; seed += 1) {
        const action = await answer(g, () =>
          make() instanceof RandomLegalAgent ? new RandomLegalAgent({ seed }) : make(),
        );
        expect(action.kind).not.toBe('activateAbility');
      }
    }
  });
});

describe('the instant that makes Islands give more', () => {
  const board = (islands: number, hand: readonly string[]) =>
    scenario()
      .define(TIDE)
      .define(BIG)
      .seat(0)
      .hand(TIDE.name, ...hand)
      .battlefield(...Array.from({ length: islands }, () => 'Island'))
      .library(...library)
      .seat(1)
      .library(...library)
      .at('precombatMain', { active: 0 })
      .build();

  for (const [i, name] of ['casual', 'heuristic'].entries()) {
    const make = AGENTS[i];
    if (make === undefined) continue;
    test(`${name}: cast when it makes the big spell payable`, async () => {
      const g = board(4, [BIG.name]);
      expect(await answer(g, make)).toEqual({ kind: 'castSpell', object: g.id(TIDE.name) });
    });

    test(`${name}: not cast with nothing it would pay for`, async () => {
      for (const g of [board(3, []), board(3, ['Divination']), board(2, [BIG.name])]) {
        const action = await answer(g, make);
        const tide = g.id(TIDE.name);
        expect(action.kind === 'castSpell' && action.object === tide).toBe(false);
      }
    });
  }
});
