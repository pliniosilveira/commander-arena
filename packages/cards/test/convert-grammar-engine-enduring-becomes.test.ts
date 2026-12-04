// The Enduring Enchantments deck (issue 131), group B (permanents that become creatures): the REAL Oracle text of Destiny Spinner and Starfield of Nyx (golden.jsonl) goes through the grammar as a card
// with no override and is played through applyAction. Enchantments are SYNTHETIC stored cards. Pins: CR 613.8 and 613.4b (Starfield), CR 611.2a (until end of turn), 613.1d, 613.1f, 613.4b, 205.1b, 107.3c, 608.2h.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SPINNER = real('Destiny Spinner');
const STARFIELD = real('Starfield of Nyx');
const BIG = parsed('SYNTHETIC Becomes Big Enchantment', 'Enchantment', '', { manaCost: '{3}{W}' });
const FREE = parsed('SYNTHETIC Becomes Free Enchantment', 'Enchantment', '');
const AURA = parsed('SYNTHETIC Becomes Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{2}{W}',
});
const SHRINE = parsed('SYNTHETIC Becomes Shrine', 'Enchantment — Shrine', '');
const ABILITY = SPINNER.faces[0]?.abilities.findIndex((a) => a.kind === 'activated') ?? -1;
const FILLER = Array.from({ length: 40 }, () => 'Island');

const game = (shrines: number) => {
  const b = scenario()
    .define(SPINNER)
    .define(SHRINE)
    .seat(0)
    .library(...FILLER)
    .battlefield(SPINNER.name, { label: 'spinner' })
    .battlefield('Forest', { label: 'forest' })
    .battlefield('Forest')
    .battlefield('Forest')
    .battlefield('Forest')
    .battlefield('Forest');
  for (let i = 0; i < shrines; i += 1) b.battlefield(SHRINE.name);
  return b
    .seat(1)
    .library(...FILLER)
    .battlefield('Mountain', { label: 'theirs' })
    .at('precombatMain', { active: 0 })
    .build();
};

describe('Destiny Spinner (real text)', () => {
  test('the target land becomes an X/X Elemental creature with trample and haste, X the enchantments you control', () => {
    // The Spinner is an enchantment creature too: 1 + 2 Shrines.
    const g = game(2);
    g.act(0).activate('spinner', { ability: ABILITY, targets: ['forest'], pay: true });
    g.passAll();
    g.expect.derived('forest', { types: ['land', 'creature'], subtypes: ['Forest', 'Elemental'] });
    g.expect.derived('forest', { keywords: ['trample', 'haste'] });
    g.expect.pt('forest', 3, 3);
    g.expect.invariants();
  });

  test('only a land you control can be the target', () => {
    const g = game(1);
    expect(() =>
      g.act(0).activate('spinner', { ability: ABILITY, targets: ['theirs'], pay: true }),
    ).toThrow();
  });

  test('the effect ends at the cleanup step', () => {
    const g = game(1);
    g.act(0).activate('spinner', { ability: ABILITY, targets: ['forest'], pay: true });
    g.passAll();
    g.expect.derived('forest', { types: ['land', 'creature'] });
    g.advanceTo('cleanup');
    g.expect.derived('forest', { types: ['land'] });
  });
});

const field = (others: readonly string[], aura = false) => {
  const b = scenario()
    .define(STARFIELD)
    .define(BIG)
    .define(FREE)
    .define(AURA)
    .seat(0)
    .library(...FILLER)
    .battlefield(STARFIELD.name, { label: 'starfield' });
  others.forEach((name, i) => {
    b.battlefield(name, { label: `e${i}` });
  });
  if (aura) b.battlefield(AURA.name, { label: 'aura' });
  return b
    .seat(1)
    .library(...FILLER)
    .battlefield(BIG.name, { label: 'theirs' })
    .at('precombatMain', { active: 0 })
    .build();
};

describe('Starfield of Nyx (real text)', () => {
  test('with five enchantments each other non-Aura enchantment is a creature with base power and toughness its mana value', () => {
    const g = field([BIG.name, BIG.name, FREE.name, FREE.name]);
    g.expect.derived('e0', { types: ['enchantment', 'creature'] });
    g.expect.pt('e0', 4, 4);
    g.expect.pt('e2', 0, 0);
    // The permanent itself is not "each other".
    g.expect.derived('starfield', { types: ['enchantment'] });
    g.expect.invariants();
  });

  test('with four enchantments nothing is a creature (CR 611.3a: the condition is read all the time)', () => {
    const g = field([BIG.name, BIG.name, FREE.name]);
    g.expect.derived('e0', { types: ['enchantment'] });
    g.expect.derived('e1', { types: ['enchantment'] });
  });

  test('an Aura is not a creature, and counts toward the five', () => {
    const g = field([BIG.name, BIG.name, FREE.name], true);
    g.expect.derived('aura', { types: ['enchantment'] });
    g.expect.derived('e0', { types: ['enchantment', 'creature'] });
    g.expect.pt('e0', 4, 4);
  });

  test('only the enchantments you control are made creatures', () => {
    const g = field([BIG.name, BIG.name, FREE.name, FREE.name]);
    g.expect.derived('theirs', { types: ['enchantment'] });
  });
});

const CACOPHONY = real('Cacophony Unleashed');
const NEW_SHRINE = parsed('SYNTHETIC Becomes New Shrine', 'Enchantment — Shrine', '', {
  manaCost: '{W}',
});
const SPELL_FILLER = parsed('SYNTHETIC Becomes Relic', 'Artifact', '', { manaCost: '{W}' });

const cacophony = () =>
  scenario()
    .define(CACOPHONY)
    .define(NEW_SHRINE)
    .define(SPELL_FILLER)
    .seat(0)
    .library(...FILLER)
    .battlefield(CACOPHONY.name, { label: 'cacophony' })
    .battlefield('Plains')
    .hand(NEW_SHRINE.name)
    .hand(SPELL_FILLER.name)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('Cacophony Unleashed (real text)', () => {
  test('another enchantment entering makes it a legendary 6/6 Nightmare God creature with menace and deathtouch, still an enchantment', () => {
    const g = cacophony();
    g.expect.derived('cacophony', { types: ['enchantment'] });
    g.act(0).cast(NEW_SHRINE.name, { pay: true });
    g.passAll();
    g.expect.derived('cacophony', {
      types: ['enchantment', 'creature'],
      subtypes: ['Nightmare', 'God'],
      supertypes: ['legendary'],
      keywords: ['menace', 'deathtouch'],
    });
    g.expect.pt('cacophony', 6, 6);
    g.expect.invariants();
  });

  test('an artifact entering does not trigger it', () => {
    const g = cacophony();
    g.act(0).cast(SPELL_FILLER.name, { pay: true });
    g.passAll();
    g.expect.derived('cacophony', { types: ['enchantment'] });
  });

  test('the effect ends at the cleanup step', () => {
    const g = cacophony();
    g.act(0).cast(NEW_SHRINE.name, { pay: true });
    g.passAll();
    g.advanceTo('cleanup');
    g.expect.derived('cacophony', { types: ['enchantment'], supertypes: [] });
  });
});
