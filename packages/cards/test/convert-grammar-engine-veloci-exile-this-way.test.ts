// Veloci-Ramp-Tor deck (issue 137), group B: "Whenever ~ enters or attacks, you may exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a
// noncreature card is exiled this way, ~ gets +1/+1 until end of turn." (CR 608.2c, 608.2d, 400.7j, 603.2). The wording is that of Deathgorge Scavenger; every card name starts with
// "SYNTHETIC". The graveyard is any player's, so the table has three seats and the target sits in the third one's graveyard.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

const scavenger = parsed(
  'SYNTHETIC Parsed Scavenger',
  'Creature — Dinosaur',
  'Whenever ~ enters or attacks, you may exile target card from a graveyard. If a creature card is exiled this way, you gain 2 life. If a noncreature card is exiled this way, ~ gets +1/+1 until end of turn.',
  { manaCost: '{G}', power: '2', toughness: '2', colors: ['G'] },
);
const bear = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const trinket = parsed('SYNTHETIC Parsed Trinket', 'Artifact', 'Flash', { manaCost: '{3}' });
const golem = parsed('SYNTHETIC Parsed Golem', 'Artifact Creature — Golem', 'Vigilance', {
  manaCost: '{3}',
  power: '1',
  toughness: '1',
});

const board = () =>
  scenario({ seats: 3 })
    .define(scavenger)
    .define(bear)
    .define(trinket)
    .define(golem)
    .seat(0)
    .life(10)
    .library(...FILLER)
    .hand(scavenger.name)
    .battlefield('Forest')
    .seat(1)
    .life(20)
    .library(...FILLER)
    .graveyard(bear.name, golem.name)
    .seat(2)
    .life(20)
    .library(...FILLER)
    .graveyard(trinket.name)
    .at('precombatMain', { active: 0 })
    .build();

describe('"you may exile target card from a graveyard. If a creature card is exiled this way, ..."', () => {
  test('a creature card is exiled: you gain 2 life and the creature is not pumped', () => {
    const g = board();
    g.act(0).cast(scavenger.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(bear.name);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(bear.name, 'exile', { seat: 1 });
    g.expect.life(0, 12);
    g.expect.pt(scavenger.name, 2, 2);
    g.expect.invariants();
  });

  test('a noncreature card of the third seat is exiled: +1/+1 and no life', () => {
    const g = board();
    g.act(0).cast(scavenger.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(trinket.name);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(trinket.name, 'exile', { seat: 2 });
    g.expect.life(0, 10);
    g.expect.pt(scavenger.name, 3, 3);
  });

  test('an artifact creature card is a creature card, not a noncreature one (ruling of 2017-09-29)', () => {
    const g = board();
    g.act(0).cast(scavenger.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(golem.name);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(golem.name, 'exile', { seat: 1 });
    g.expect.life(0, 12);
    g.expect.pt(scavenger.name, 2, 2);
  });

  test('declined: nothing is exiled, no life and no pump', () => {
    const g = board();
    g.act(0).cast(scavenger.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(bear.name);
    g.passAll();
    g.act(0).decline();
    g.expect.zone(bear.name, 'graveyard', { seat: 1 });
    g.expect.life(0, 10);
    g.expect.pt(scavenger.name, 2, 2);
  });
});
