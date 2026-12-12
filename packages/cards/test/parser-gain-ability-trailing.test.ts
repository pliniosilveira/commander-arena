// The family of Undying Malice with the duration at the end of the sentence: "target creature gains \"When ~ dies, ...\" until end of turn" and the group form. Parsed through the grammar
// only, then played through applyAction. Every card here is SYNTHETIC (the text is the template of the real cards, the names are not).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const DIES =
  "When this creature dies, return it to the battlefield tapped under its owner's control with a +1/+1 counter on it.";
const trailing = parsed(
  'SYNTHETIC Trailing Malice',
  'Instant',
  `Target creature gains "${DIES}" until end of turn.`,
  { manaCost: '{B}' },
);
const group = parsed(
  'SYNTHETIC Group Malice',
  'Instant',
  `Creatures you control gain "${DIES}" until end of turn.`,
  { manaCost: '{B}' },
);
const wrath = parsed('SYNTHETIC Wrath', 'Sorcery', 'Destroy all creatures.', { manaCost: '{B}' });
const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});

const table = (spell: string) => {
  const b = scenario({ seats: 2 }).define(trailing).define(group).define(wrath).define(bear);
  for (let s = 0; s < 2; s += 1) b.seat(s).library('Plains', 'Plains', 'Plains');
  b.seat(0)
    .hand(spell, wrath.name)
    .battlefield('Swamp')
    .battlefield('Swamp')
    .battlefield(bear.name);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the duration after the quote', () => {
  test('target creature: the creature the spell chose comes back tapped with a +1/+1 counter', () => {
    const g = table(trailing.name);
    g.act(0).cast(trailing.name, { targets: [bear.name], pay: true });
    g.passAll();
    g.act(0).cast(wrath.name, { pay: true });
    g.passAll();
    g.expect.zone(bear.name, 'battlefield', { seat: 0 });
    g.expect.tapped(bear.name);
    g.expect.counters(bear.name, { '+1/+1': 1 });
  });

  test('creatures you control: each one comes back', () => {
    const g = table(group.name);
    g.act(0).cast(group.name, { pay: true });
    g.passAll();
    g.act(0).cast(wrath.name, { pay: true });
    g.passAll();
    g.expect.zone(bear.name, 'battlefield', { seat: 0 });
    g.expect.counters(bear.name, { '+1/+1': 1 });
  });
});
