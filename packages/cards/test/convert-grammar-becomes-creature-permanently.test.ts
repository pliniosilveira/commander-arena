// "When an opponent casts an instant spell, if ~ is an enchantment, it becomes a 4/4 Ape creature." and "..., it becomes a 1/1 Bird creature with flying." (Hidden Gibbons, Veil of Birds,
// Opal Caryatid and the rest of the cycle; CR 603.4, 205.1a, 611.2a, 613.1d, 613.1f, 613.4b). The cards here are SYNTHETIC copies of the real wordings.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GIBBONS = parsed(
  'SYNTHETIC Gibbons',
  'Enchantment',
  'When an opponent casts an instant spell, if ~ is an enchantment, it becomes a 4/4 Ape creature.',
  { manaCost: '{3}{G}' },
);
const BIRDS = parsed(
  'SYNTHETIC Birds',
  'Enchantment',
  'When an opponent casts a spell, if ~ is an enchantment, it becomes a 1/1 Bird creature with flying.',
  { manaCost: '{U}' },
);
const KNIGHT = parsed(
  'SYNTHETIC Knight',
  'Enchantment',
  'When an opponent casts a creature spell, if ~ is an enchantment, it becomes a 3/3 Knight creature with first strike.',
  { manaCost: '{2}{W}' },
);
const ZAP = parsed('SYNTHETIC Zap', 'Instant', 'Draw a card.', { manaCost: '{U}' });
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{G}',
  power: '2',
  toughness: '2',
});

describe('the cards', () => {
  test('are valid and become creatures for good', () => {
    for (const card of [GIBBONS, BIRDS, KNIGHT]) expect(validateCard(card)).toEqual([]);
    expect(JSON.stringify(GIBBONS)).toContain('"permanent"');
    expect(JSON.stringify(BIRDS)).toContain('"flying"');
  });
});

describe('the grammar reads only the whole wording', () => {
  test.each([
    // "it" is the spell without the permanent's own condition in front of it.
    'When an opponent casts an instant spell, it becomes a 4/4 Ape creature.',
    // A quoted ability and protection stay unread.
    'When an opponent casts an instant spell, if ~ is an enchantment, it becomes a 4/4 Ape creature with protection from red.',
    'When an opponent casts a spell, if ~ is an enchantment, it becomes a 4/4 Serpent creature with "~ can\'t attack unless defending player controls an Island."',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'enchantment').text).toBe(text);
  });
});

describe('at the table', () => {
  const table = (card: typeof GIBBONS, hand: readonly string[]): ScenarioGame => {
    let s = scenario().define(card).define(ZAP).define(BEAR);
    s = s.seat(0).battlefield(card.name, { label: 'ench' });
    const g = s
      .seat(1)
      .hand(...hand)
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .library('Forest', 'Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    return g;
  };

  test('an instant cast by the opponent makes it a 4/4 creature', () => {
    const g = table(GIBBONS, [ZAP.name]);
    g.act(1).cast(ZAP.name, { pay: true });
    g.passAll();
    g.expect.pt('ench', 4, 4);
    g.expect.invariants();
  });

  test('a creature spell is not an instant: nothing happens', () => {
    const g = table(GIBBONS, [BEAR.name]);
    g.act(1).cast(BEAR.name, { pay: true });
    g.passAll();
    expect(g.state.objects[g.id('ench')]?.zone).toBe('battlefield');
    expect(JSON.stringify(g.view(0))).not.toContain('"Ape"');
    g.expect.invariants();
  });

  test('a spell makes the Birds a flying 1/1; a second spell changes nothing more', () => {
    const g = table(BIRDS, [ZAP.name, BEAR.name]);
    g.act(1).cast(ZAP.name, { pay: true });
    g.passAll();
    g.expect.pt('ench', 1, 1);
    g.expect.derived('ench', { types: ['creature'], subtypes: ['Bird'], keywords: ['flying'] });
    g.act(1).cast(BEAR.name, { pay: true });
    g.passAll();
    g.expect.pt('ench', 1, 1);
    g.expect.invariants();
  });

  test('the controller casting a spell does not turn it', () => {
    const s = scenario().define(BIRDS).define(ZAP);
    const g = s
      .seat(0)
      .hand(ZAP.name)
      .battlefield('Island', { count: 2 })
      .battlefield(BIRDS.name, { label: 'ench' })
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(ZAP.name, { pay: true });
    g.passAll();
    expect(JSON.stringify(g.view(0))).not.toContain('"Bird"');
  });
});
