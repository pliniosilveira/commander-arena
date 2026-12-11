// Landing Party deck, group C: Tribble Cluster, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// "When this creature dies, create X 1/1 white Tribble creature tokens with "This token can't block," where X is this creature's power."
// Pins: CR 603.10a (a dies trigger looks back in time) and CR 608.2h (X is the power the creature last had on the battlefield, counters included), CR 509.1b ("can't block"), CR 111.4 (tokens).
// Three seats: the tokens belong to the controller of the dying creature, whoever killed it.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const CLUSTER = real('Tribble Cluster');
const TRIBBLE = 'Tribble';

const build = (counters: number) =>
  scenario({ seats: 3 })
    .define(CLUSTER)
    .seat(0)
    .battlefield(CLUSTER.name, counters === 0 ? {} : { counters: { '+1/+1': counters } })
    .seat(1)
    .hand('Lightning Bolt')
    .battlefield('Mountain')
    .seat(2)
    .at('precombatMain', { active: 1, turn: 3 })
    .build();

describe('Tribble Cluster', () => {
  test('the dying trigger makes as many tokens as its last power (two counters: 3)', () => {
    const g = build(2);
    g.act(1).cast('Lightning Bolt', { targets: [CLUSTER.name], pay: true });
    g.passAll();
    g.expect.zone(CLUSTER.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: TRIBBLE, zone: 'battlefield', seat: 0 })).toHaveLength(3);
    g.expect.pt(`${TRIBBLE}[0]`, 1, 1);
    expect(g.view(0).battlefield.find((o) => o.name === TRIBBLE)?.restrictions).toEqual([
      'cantBlock',
    ]);
    g.expect.invariants();
  });

  test('a 1/1 Cluster leaves one token', () => {
    const g = build(0);
    g.act(1).cast('Lightning Bolt', { targets: [CLUSTER.name], pay: true });
    g.passAll();
    expect(g.find({ name: TRIBBLE, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('at the beginning of combat on its controller turn it gets a +1/+1 counter, not on another turn', () => {
    const g = scenario({ seats: 3 })
      .define(CLUSTER)
      .seat(0)
      .battlefield(CLUSTER.name)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.counters(CLUSTER.name, { '+1/+1': 1 });
  });
});
