// Drannith Magistrate, Ranger-Captain of Eos and Archway of Innovation, read from their real Oracle text, with the computer players: what they are offered is what the engine
// accepts, they answer the improvise question of a spell the Archway helps (CR 702.126a), and they do not throw the Ranger-Captain away with nothing to stop.
import { readFileSync } from 'node:fs';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '@commander-arena/ai';
import {
  createFixtureRegistry,
  fromGoldenCard,
  importCard,
  parseGolden,
} from '@commander-arena/cards';
import {
  type Action,
  applyAction,
  type CardDefinition,
  getLegalActions,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { lordWording } from '../src/game/static-text';

const golden = parseGolden(
  readFileSync(
    new URL('../../../packages/cards/test/fixtures/corpus/golden.jsonl', import.meta.url),
    'utf8',
  ),
);

function real(name: string): CardDefinition {
  const card = golden.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, createFixtureRegistry({}));
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CTX = { now: () => 0, budgetMs: 2000 } as never;
const agents = () => [
  new RandomLegalAgent({ seed: 5 }),
  new CasualAgent({ seed: 5 }),
  new HeuristicAgent({ seed: 5 }),
];

async function answer(g: ScenarioGame, agent: ReturnType<typeof agents>[number]): Promise<Action> {
  const view = g.view(g.deciding);
  if (view.pending === null) throw new Error('nothing to answer');
  return agent.decide(view, view.pending, CTX);
}

describe('the computer players with the three cards', () => {
  test('Archway: every player answers the improvise question legally', async () => {
    for (const agent of agents()) {
      const b = scenario({ seats: 2 }).define(real('Archway of Innovation'));
      b.seat(0)
        .battlefield('Archway of Innovation', 'Island')
        .battlefield('SYNTHETIC Trinket', 'SYNTHETIC Trinket', 'SYNTHETIC Trinket')
        .hand('Serra Angel')
        .library('Island', 'Island')
        .pool('WWWW');
      const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
      g.act(0).activate('Archway of Innovation', { ability: 2, pay: true });
      g.passAll();
      g.act(0).cast('Serra Angel');
      expect(g.state.pending?.kind).toBe('choosePayOptions');
      const chosen = await answer(g, agent);
      expect(applyAction(g.state, 0, chosen).ok, JSON.stringify(chosen)).toBe(true);
    }
  });

  test('Drannith: no computer player is offered, or takes, a cast from outside its hand', async () => {
    for (const agent of agents()) {
      const b = scenario({ seats: 3 }).define(real('Drannith Magistrate'));
      b.seat(0).battlefield('Drannith Magistrate').library('Island', 'Island');
      b.seat(1).commander('Isamaru, Hound of Konda').library('Island', 'Island').pool('W');
      b.seat(2).library('Island', 'Island');
      const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
      expect(getLegalActions(g.state, 1).some((a) => a.kind === 'castSpell')).toBe(false);
      const chosen = await answer(g, agent);
      expect(applyAction(g.state, 1, chosen).ok).toBe(true);
    }
  });

  test('Ranger-Captain is not sacrificed on its own turn with nothing to stop', async () => {
    for (const agent of [new CasualAgent({ seed: 5 }), new HeuristicAgent({ seed: 5 })]) {
      const b = scenario({ seats: 2 }).define(real('Ranger-Captain of Eos'));
      b.seat(0).battlefield('Ranger-Captain of Eos').library('Island', 'Island');
      b.seat(1).library('Island', 'Island');
      const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
      const chosen = await answer(g, agent);
      expect(chosen.kind).not.toBe('activateAbility');
    }
  });

  test('the card text the app words for Drannith', () => {
    const ability = real('Drannith Magistrate').faces[0]?.abilities[0];
    if (ability?.kind !== 'static') throw new Error('not static');
    expect(lordWording(ability.static, {} as never)).toBe(
      "Your opponents can't cast spells from anywhere other than their hands",
    );
  });
});
