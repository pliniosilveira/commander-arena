// Blunder suite (issue 624), artifact and enchantment removal (issue 795): the HeuristicAgent (seat 0) casts a sorcery
// that destroys up to one artifact or enchantment of each opponent, and picks which. The answer in the report took
// a rock that makes one mana and left Sol Ring, which makes two. The convention of the suite is in `removal.test.ts`.
import type { CardDefinition, ChosenTarget } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic } from '../heuristic-helpers';
import { blunderAgent, nameOf } from './drive';

const SWEEP = 'SYNTHETIC Razing Sweep'; // {2}{W}: for each opponent, destroy up to one target artifact or enchantment
const PLAINS = ['Plains', 'Plains', 'Plains'];

/** SYNTHETIC: a noncreature artifact of `cost`, with `{T}: Add {C}.` when `mana` (not a real card). */
function artifact(name: string, cost: string, mana: boolean): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: [cost],
        supertypes: [],
        types: ['artifact'],
        subtypes: [],
        colors: [],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        oracleText: mana ? '{T}: Add {C}.' : '',
        abilities: mana
          ? [{ kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['C'] } }]
          : [],
        spell: null,
      },
    ],
    colorIdentity: [],
    support: 'supported',
  };
}

/** Seat 0 in its main phase with the sweep and three Plains; seat 1 with `theirs`, in that order. */
function setup(theirs: readonly string[], defs: readonly CardDefinition[]) {
  let b = scenario();
  for (const d of defs) b = b.define(d);
  b = b
    .seat(0)
    .hand(SWEEP)
    .battlefield(...PLAINS)
    .landsPlayed(1)
    .library('Island', { count: 10 })
    .seat(1)
    .library('Island', { count: 10 });
  for (const t of theirs) b = b.battlefield(t);
  return b.at('precombatMain', { active: 0 }).build();
}

/** The names of the targets the agent picks for the sweep, or null when it does not cast it. */
async function picked(g: ReturnType<typeof setup>): Promise<string[] | null> {
  const agent = blunderAgent();
  const cast = await askHeuristic(g, agent);
  if (cast.kind !== 'castSpell' || cast.object !== g.id(SWEEP)) return null;
  g.choose(cast);
  const answer = await askHeuristic(g, agent);
  if (answer.kind !== 'chooseTargets') throw new Error(`chooseTargets expected: ${answer.kind}`);
  return answer.targets.map((t: ChosenTarget) =>
    t.kind === 'object' ? nameOf(g, t.id) : 'player',
  );
}

describe('artifact removal goes at the best artifact', () => {
  test('the sweep takes Sol Ring, not the rock that makes one mana', async () => {
    // Wrong to take the small rock here: both are plain mana rocks, and Sol Ring makes twice the mana.
    const rock = artifact('SYNTHETIC Mind Rock', '2', true);
    const g = setup([rock.name, 'Sol Ring'], [rock]);
    expect(await picked(g)).toEqual(['Sol Ring']);
  });

  test('the sweep takes a five-mana artifact over a rock that makes one mana', async () => {
    // The exception: making mana is not all an artifact is worth; the costly one is the bigger card here.
    const rock = artifact('SYNTHETIC Mind Rock', '2', true);
    const relic = artifact('SYNTHETIC Heavy Relic', '5', false);
    const g = setup([rock.name, relic.name], [rock, relic]);
    expect(await picked(g)).toEqual([relic.name]);
  });
});
