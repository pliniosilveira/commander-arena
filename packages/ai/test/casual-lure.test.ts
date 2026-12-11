// CR 509.1c: "All creatures able to block this creature do so" (a lure). The engine offers only the declaration that obeys the most requirements, and the CasualAgent and the
// HeuristicAgent answer with a declaration it accepts, even where they would rather block another attacker with a creature that can block the lure. Cards are SYNTHETIC.
import {
  type Action,
  applyAction,
  type CardDefinition,
  getLegalActions,
  syntheticCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const BEARS = 'Grizzly Bears';
const LURE = 'SYNTHETIC Lure Beast';

function withAbilities(name: string, extra: readonly object[]): CardDefinition {
  const base = syntheticCard('SYNTHETIC Vanilla 2/2');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return {
    ...base,
    name,
    faces: [{ ...face, name, abilities: [...face.abilities, ...extra] }],
  } as CardDefinition;
}

const lureAbility = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBeBlockedByAll' },
};
const LURE_CARD = withAbilities(LURE, [lureAbility]);

/** Seat 0 attacks seat 1 with the lure and a 2/2; seat 1 has `defenders`. */
function lureCombat(defenders: readonly string[]): ScenarioGame {
  const b = scenario()
    .define(LURE_CARD)
    .seat(0)
    .battlefield(LURE, { label: 'lure' })
    .battlefield('SYNTHETIC Vanilla 2/2', { label: 'other' })
    .seat(1);
  defenders.forEach((d, i) => {
    b.battlefield(d, { label: `d${i}` });
  });
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([
    { attacker: 'lure', target: { player: 1 } },
    { attacker: 'other', target: { player: 1 } },
  ]);
  g.advanceTo('declareBlockers');
  return g;
}

const agents = [
  ['casual', (seed: number) => new CasualAgent({ seed })],
  ['heuristic', (seed: number) => new HeuristicAgent({ seed })],
] as const;

async function answer(g: ScenarioGame, agent: (typeof agents)[number][1], seed: number) {
  const view = g.view(1);
  if (view.pending === null) throw new Error('no decision');
  return agent(seed).decide(view, view.pending, CTX);
}

describe('the legal actions hold only declarations that obey the lure', () => {
  test('no "no block" and no partial declaration is offered', () => {
    const g = lureCombat([BEARS, BEARS]);
    const declarations = getLegalActions(g.state, 1).filter(
      (a): a is Extract<Action, { kind: 'declareBlockers' }> => a.kind === 'declareBlockers',
    );
    expect(declarations).toHaveLength(1);
    const blocks = declarations[0]?.blocks ?? [];
    expect(blocks.filter((b) => b.attacker === g.id('lure'))).toHaveLength(2);
  });
});

describe.each(agents)('%s agent under a lure', (_name, make) => {
  test.each([1, 2, 3, 4, 5])(
    'every creature able to block the lure does (seed %i)',
    async (seed) => {
      const g = lureCombat([BEARS, BEARS, BEARS]);
      const action = await answer(g, make, seed);
      if (action.kind !== 'declareBlockers') throw new Error('expected a block declaration');
      expect(action.blocks.filter((b) => b.attacker === g.id('lure'))).toHaveLength(3);
      expect(applyAction(g.state, 1, action).ok).toBe(true);
    },
  );

  test('a single creature that could block the weaker attacker blocks the lure instead', async () => {
    const g = lureCombat([BEARS]);
    const action = await answer(g, make, 7);
    if (action.kind !== 'declareBlockers') throw new Error('expected a block declaration');
    expect(action.blocks).toEqual([{ blocker: g.id('d0'), attacker: g.id('lure') }]);
    expect(applyAction(g.state, 1, action).ok).toBe(true);
  });
});
