import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wordings of creatures that can't be the target of spells or abilities of some sources (CR 115.1, 604.1, 105.2).
const creature = (name: string, text: string, cost = '{1}{G}') =>
  parsed(name, 'Creature — Beast', text, { manaCost: cost, power: '2', toughness: '2' });

describe('reads the wordings', () => {
  it.each([
    ["SYNTHETIC Mask can't be the target of white spells or abilities from white sources."],
    ["SYNTHETIC Mask can't be the target of nongreen spells or abilities from nongreen sources."],
    [
      "SYNTHETIC Mask can't be the target of nongreen spells your opponents control or abilities from nongreen sources your opponents control.",
    ],
    ["SYNTHETIC Mask can't be the target of black or red spells your opponents control."],
    ["SYNTHETIC Mask can't be the target of blue or black spells."],
    ["SYNTHETIC Mask can't be the target of abilities your opponents control."],
    [
      "SYNTHETIC Mask can't be the target of abilities from artifact sources your opponents control.",
    ],
  ])('%s', (text) => {
    expect(JSON.stringify(creature('SYNTHETIC Mask', text))).toContain('"cantBeTargetedBySources"');
  });
  it('reads the colors, the negation and the opponents', () => {
    const json = JSON.stringify(
      creature(
        'SYNTHETIC Mask',
        "SYNTHETIC Mask can't be the target of nongreen spells your opponents control or abilities from nongreen sources your opponents control.",
      ),
    );
    expect(json).toContain('"notColors":["G"]');
    expect(json).toContain('"opponentsOnly":true');
  });
});

const BEAST = creature(
  'SYNTHETIC Beast',
  "SYNTHETIC Beast can't be the target of nongreen spells or abilities from nongreen sources.",
);
const BOLT = parsed(
  'SYNTHETIC Bolt',
  'Instant',
  'SYNTHETIC Bolt deals 2 damage to target creature.',
  {
    manaCost: '{R}',
  },
);
const SPROUT = parsed(
  'SYNTHETIC Sprout',
  'Instant',
  'Target creature gets +1/+1 until end of turn.',
  {
    manaCost: '{G}',
  },
);
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const game = () =>
  scenario()
    .define(BEAST)
    .define(BOLT)
    .define(SPROUT)
    .seat(0)
    .hand(BOLT.name, SPROUT.name)
    .battlefield(BEAST.name, 'Mountain', 'Forest')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('what it stops', () => {
  test('a nongreen spell, whoever controls it', () => {
    const g = game();
    g.expect.illegal(0, { cast: BOLT.name }); // the Beast is the only creature to aim at
  });
  test('a green spell may target it', () => {
    const g = game();
    g.expect.legal(0, { cast: SPROUT.name });
  });
});

const WARDEN = creature(
  'SYNTHETIC Warden',
  "SYNTHETIC Warden can't be the target of black or red spells your opponents control.",
);
describe('the opponents only', () => {
  test('its controller may still target it with a red spell', () => {
    const g = scenario()
      .define(WARDEN)
      .define(BOLT)
      .seat(0)
      .hand(BOLT.name)
      .battlefield(WARDEN.name, 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.legal(0, { cast: BOLT.name });
  });
});
