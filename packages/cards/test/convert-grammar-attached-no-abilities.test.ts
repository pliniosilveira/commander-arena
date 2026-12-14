// "Enchanted creature can't attack or block, and its activated abilities can't be activated." (Arrest, Faith's Fetters-like Auras, Petrify, Prison Term and the other Pacifism-with-a-lock
// Auras; CR 602.5, 605.1a (a mana ability is an activated ability), 508.1a, 509.1a, 502.3): each restriction is its own static ability of the Aura. SYNTHETIC cards; the Oracle wordings
// are those of reports/families.json (the owner's run). Played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const aura = (text: string) =>
  parsed('SYNTHETIC Lock Aura', 'Enchantment — Aura', `Enchant creature\n${text}`, {
    manaCost: '{1}{W}',
  });
const AURA = aura(
  "Enchanted creature can't attack or block, and its activated abilities can't be activated.",
);
const PINGER = parsed(
  'SYNTHETIC Pinger',
  'Creature — Human Wizard',
  '{T}: ~ deals 1 damage to any target.',
  { manaCost: '{2}{U}', power: '1', toughness: '1' },
);

describe('the attached lock (CR 602.5, 605.1a)', () => {
  test('the Aura is valid and its restrictions are three static abilities of the enchanted creature', () => {
    expect(validateCard(AURA)).toEqual([]);
    const statics = (AURA.faces[0]?.abilities ?? []).filter((a) => a.kind === 'static');
    expect(statics.map((a) => (a.kind === 'static' ? a.static : undefined))).toMatchObject([
      { kind: 'restriction', restriction: 'cantAttack' },
      { kind: 'restriction', restriction: 'cantBlock' },
      { kind: 'restriction', restriction: 'cantActivateAbilities' },
    ]);
  });

  test('without the Aura the creature may activate', () => {
    const g = scenario()
      .define(PINGER)
      .seat(0)
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .battlefield(PINGER.name)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.act(1).activate(PINGER.name, { targets: [{ player: 0 }] });
  });

  test('with the Aura its activated ability cannot be activated', () => {
    const g = scenario()
      .define(AURA)
      .define(PINGER)
      .seat(0)
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .battlefield(PINGER.name, { label: 'pinger' })
      .battlefield(AURA.name, { attachedTo: 'pinger' })
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    expect(() => g.act(1).activate(PINGER.name, { targets: [{ player: 0 }] })).toThrow();
  });

  test('a mana ability is an activated ability too (CR 605.1a)', () => {
    const g = scenario()
      .define(AURA)
      .seat(0)
      .library('Island', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .battlefield('Llanowar Elves', { label: 'elves' })
      .battlefield(AURA.name, { attachedTo: 'elves' })
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    expect(() => g.act(1).activate('Llanowar Elves')).toThrow();
  });

  test('a creature without the Aura is not locked', () => {
    const g = scenario()
      .define(AURA)
      .define(PINGER)
      .seat(0)
      .library('Island', 'Island')
      .battlefield(PINGER.name, { label: 'mine' })
      .seat(1)
      .library('Island', 'Island')
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield(AURA.name, { attachedTo: 'bears' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(PINGER.name, { targets: [{ player: 1 }] });
  });
});

describe('the wordings that stay unread', () => {
  test.each([
    // "unless they're mana abilities" is a different restriction: a mana ability stays legal
    "Enchanted creature can't attack or block, and its activated abilities can't be activated unless they're mana abilities.",
    "Enchanted creature can't attack or block, and its triggered abilities can't be activated.",
    "Enchanted creature can't attack or block, and its activated abilities can be activated.",
    "Enchanted creature can't attack or block and its activated abilities can't be activated this turn.",
    "Enchanted creature's activated abilities can't be activated.",
  ])('SYNTHETIC near miss: %s', (text) => {
    expect(dropped(text, 'enchantment', ['Aura']), text).toBeTruthy();
  });
});
