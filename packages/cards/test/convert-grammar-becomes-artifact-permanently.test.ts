import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "<target> becomes an artifact in addition to its other types." with no duration (CR 205.1b, 611.2a, 613.1d): an effect of a resolving ability that lasts for the rest of the game.
describe('reads the wordings', () => {
  it('a target creature, in an activated ability', () => {
    const card = parsed(
      'SYNTHETIC Memnarch Echo',
      'Creature — Wizard',
      '{1}{U}{U}: Target permanent becomes an artifact in addition to its other types.',
      { manaCost: '{4}', power: '1', toughness: '1' },
    );
    const json = JSON.stringify(card);
    expect(json).toContain('"setTypes"');
    expect(json).toContain('"permanent"');
    expect(json).toContain('"artifact"');
  });
  it('"that creature" after a counter was put on it', () => {
    const card = parsed(
      'SYNTHETIC Transmogrant Echo',
      'Artifact',
      '{T}, Sacrifice this artifact: Put a +1/+1 counter on target nonartifact creature. That creature becomes an artifact in addition to its other types.',
      { manaCost: '{1}' },
    );
    expect(JSON.stringify(card)).toContain('"permanent"');
  });
  it('"that creature" after a counter was put on up to one target creature', () => {
    const card = parsed(
      'SYNTHETIC Scriptures Echo',
      'Creature — Wizard',
      '{2}: Put a +1/+1 counter on up to one target creature. That creature becomes an artifact in addition to its other types.',
      { manaCost: '{3}{B}', power: '1', toughness: '1' },
    );
    expect(JSON.stringify(card)).toContain('"artifact"');
  });
});

const ALCHEMIST = parsed(
  'SYNTHETIC Alchemist',
  'Creature — Wizard',
  '{1}: Target creature becomes an artifact in addition to its other types.',
  { manaCost: '{1}', power: '1', toughness: '1' },
);
const SHATTER = parsed('SYNTHETIC Shatter', 'Sorcery', 'Destroy target artifact.', {
  manaCost: '{R}',
});
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const game = () =>
  scenario()
    .define(ALCHEMIST)
    .define(SHATTER)
    .seat(0)
    .hand(SHATTER.name)
    .battlefield(ALCHEMIST.name, 'Mountain', 'Mountain')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('what it does', () => {
  test('the creature is an artifact afterwards, and was not before', () => {
    const g = game();
    g.expect.illegal(0, { cast: SHATTER.name }); // no artifact on the battlefield yet
    g.act(0).activate(ALCHEMIST.name, { pay: true, targets: [{ name: ALCHEMIST.name }] });
    g.passAll();
    g.expect.legal(0, { cast: SHATTER.name }); // it is an artifact creature now
  });
  test('and it stays one after the turn ends (no duration)', () => {
    const g = game();
    g.act(0).activate(ALCHEMIST.name, { pay: true, targets: [{ name: ALCHEMIST.name }] });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.legal(0, { cast: SHATTER.name });
  });
});
