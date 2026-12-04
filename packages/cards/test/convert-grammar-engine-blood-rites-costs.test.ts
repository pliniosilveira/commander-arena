// Blood Rites deck (issue 135), group B (costs and mana): the REAL Oracle text of each card (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an
// engine scenario and is played through applyAction, with 2, 3 and 4 seats where an opponent is named.
// Pins (numbers as the code and docs already cite them; the CR text was not available here, so they are unchecked against it): CR 702.79a (Persist), CR 613.1f (an effect gives an
// ability, layer 6), CR 611.2a and 611.2c (an effect of a resolving ability and its group), CR 602.2 (activating an ability), CR 118.12 (costs).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BOLT = 'Lightning Bolt';

describe('Dusk Legion Sergeant', () => {
  const sergeant = real('Dusk Legion Sergeant');
  const NAME = sergeant.name;
  const VAMP = 'SYNTHETIC Blood Vampire'; // Vampire 2/2
  const VAMP2 = 'SYNTHETIC Blood Vampire Two'; // Vampire 3/3
  const HUMAN = 'SYNTHETIC Blood Human'; // Human 2/2
  const FOE = 'SYNTHETIC Blood Foe Vampire'; // another player's Vampire 2/2
  const MAKER = 'SYNTHETIC Blood Token Maker';
  const vamp = parsed(VAMP, 'Creature — Vampire', '', { power: '2', toughness: '2' });
  const vamp2 = parsed(VAMP2, 'Creature — Vampire', '', { power: '3', toughness: '3' });
  const human = parsed(HUMAN, 'Creature — Human', '', { power: '2', toughness: '2' });
  const foe = parsed(FOE, 'Creature — Vampire', '', { power: '2', toughness: '2' });
  const maker = parsed(
    MAKER,
    'Creature — Vampire',
    '{B}: Create a 1/1 black Vampire creature token.',
    {
      power: '1',
      toughness: '1',
    },
  );

  const table = (seats: 2 | 3 | 4) =>
    scenario({ seats })
      .define(sergeant)
      .define(vamp)
      .define(vamp2)
      .define(human)
      .define(foe)
      .define(maker);

  const base = (seats: 2 | 3 | 4) => {
    const b = table(seats).at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .battlefield(VAMP, VAMP2, HUMAN)
      .hand(BOLT)
      .battlefield('Swamp', 'Swamp', 'Mountain')
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1)
      b.seat(s as 1 | 2 | 3)
        .battlefield(FOE)
        .library(...FILLER);
    return b;
  };

  test('the card is valid and its ability gives persist to the group', () => {
    expect(validateCard(sergeant)).toEqual([]);
  });

  test('{1}{B}, sacrifice it: each nontoken Vampire you control gains persist until end of turn, and only those', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = base(seats).build();
      g.act(0).activate(NAME, { ability: 1, pay: true });
      g.passAll();
      g.expect.zone(NAME, 'graveyard', { seat: 0 });
      g.expect.derived(VAMP, { keywords: ['persist'] });
      g.expect.derived(VAMP2, { keywords: ['persist'] });
      g.expect.derived(HUMAN, { keywords: [] });
      for (let s = 1; s < seats; s += 1)
        g.expect.derived({ name: FOE, seat: s as 1 | 2 | 3 }, { keywords: [] });
      g.expect.invariants();
    }
  });

  test('the persist it gave works: the Vampire dies and returns with a -1/-1 counter (CR 702.79a)', () => {
    const g = base(2).build();
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ name: VAMP, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(VAMP, 'battlefield', { seat: 0 });
    g.expect.counters(VAMP, { '-1/-1': 1 });
    g.expect.pt(VAMP, 1, 1);
    g.expect.derived(VAMP, { keywords: [] });
  });

  test('a token Vampire is not given persist (nontoken)', () => {
    const b = table(2).at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .battlefield(MAKER)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    const g = b.build();
    g.act(0).activate(MAKER, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.expect.derived(MAKER, { keywords: ['persist'] });
    const token = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => (o?.token ?? null)?.characteristics.name === 'Vampire');
    expect(token).toBeDefined();
    g.expect.derived(token?.id ?? '', { keywords: [] });
  });

  test('it lasts until end of turn', () => {
    const g = base(2).build();
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.expect.derived(VAMP, { keywords: ['persist'] });
    g.advanceTo('end');
    g.passAll();
    g.expect.derived(VAMP, { keywords: [] });
  });
});

describe('Oathsworn Vampire', () => {
  const oath = real('Oathsworn Vampire');
  const NAME = oath.name;
  const BALM = 'SYNTHETIC Blood Balm';
  const balm = parsed(BALM, 'Instant', 'You gain 3 life.', { manaCost: '{W}', colors: ['W'] });

  const make = (seats: 2 | 3 | 4) => {
    const b = scenario({ seats })
      .define(oath)
      .define(balm)
      .at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .graveyard(NAME)
      .hand(BALM)
      .battlefield('Swamp', 'Swamp', 'Plains')
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1) b.seat(s as 1 | 2 | 3).library(...FILLER);
    return b.build();
  };

  test('the card is valid', () => {
    expect(validateCard(oath)).toEqual([]);
  });

  test('without life gained this turn it cannot be cast from the graveyard', () => {
    const g = make(2);
    expect(() => g.act(0).cast(NAME, { pay: true })).toThrow();
  });

  test('after the controller gained life this turn it can be cast from the graveyard, and it enters tapped', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = make(seats);
      g.act(0).cast(BALM, { pay: true });
      g.passAll();
      g.act(0).cast(NAME, { pay: true });
      g.passAll();
      g.expect.zone(NAME, 'battlefield', { seat: 0 });
      g.expect.tapped(NAME);
      g.expect.invariants();
    }
  });

  test('another player gaining life does not count (it is "you gained")', () => {
    const b = scenario({ seats: 3 })
      .define(oath)
      .define(balm)
      .at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .graveyard(NAME)
      .battlefield('Swamp', 'Swamp')
      .library(...FILLER);
    b.seat(1)
      .hand(BALM)
      .battlefield('Plains')
      .library(...FILLER);
    b.seat(2).library(...FILLER);
    const g = b.build();
    g.act(0).pass();
    g.act(1).cast(BALM, { pay: true });
    g.passAll();
    g.expect.life(1, 43);
    expect(() => g.act(0).cast(NAME, { pay: true })).toThrow();
  });
});

describe('Master of Dark Rites', () => {
  const master = real('Master of Dark Rites');
  const NAME = master.name;
  const FODDER = 'SYNTHETIC Blood Fodder'; // Goblin 1/1
  const CLERIC = 'SYNTHETIC Blood Cleric Spell';
  const DEMON = 'SYNTHETIC Blood Demon Spell';
  const VAMPIRE = 'SYNTHETIC Blood Vampire Spell';
  const BEAR = 'SYNTHETIC Blood Bear Spell';
  const fodder = parsed(FODDER, 'Creature — Goblin', '', { power: '1', toughness: '1' });
  const spell = (name: string, type: string) =>
    parsed(name, `Creature — ${type}`, '', {
      manaCost: '{B}{B}{B}',
      colors: ['B'],
      power: '2',
      toughness: '2',
    });

  const make = (seats: 2 | 3 | 4) => {
    const b = scenario({ seats })
      .define(master)
      .define(fodder)
      .define(spell(CLERIC, 'Cleric'))
      .define(spell(DEMON, 'Demon'))
      .define(spell(VAMPIRE, 'Vampire'))
      .define(spell(BEAR, 'Bear'))
      .at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .battlefield(FODDER)
      .hand(CLERIC, DEMON, VAMPIRE, BEAR)
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1) b.seat(s as 1 | 2 | 3).library(...FILLER);
    return b.build();
  };

  test('the card is valid', () => {
    expect(validateCard(master)).toEqual([]);
  });

  test('{T}, sacrifice another creature: {B}{B}{B}, which pays for Vampire, Cleric and Demon spells and no other', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = make(seats);
      g.act(0).tapForMana(NAME);
      g.expect.zone(FODDER, 'graveyard', { seat: 0 });
      g.expect.tapped(NAME);
      g.expect.pool(0, 'BBB');
      g.expect.legal(0, { cast: VAMPIRE });
      g.expect.legal(0, { cast: CLERIC });
      g.expect.legal(0, { cast: DEMON });
      g.expect.illegal(0, { cast: BEAR });
    }
  });

  test('the mana pays a Vampire spell in full', () => {
    const g = make(2);
    g.act(0).tapForMana(NAME);
    g.act(0).cast(VAMPIRE, { pay: true });
    g.passAll();
    g.expect.zone(VAMPIRE, 'battlefield', { seat: 0 });
    g.expect.pool(0, '');
  });

  test('it cannot sacrifice itself ("another creature") and cannot be used without another creature', () => {
    const b = scenario({ seats: 2 }).define(master).at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    const g = b.build();
    expect(() => g.act(0).tapForMana(NAME)).toThrow();
    expect(() => g.act(0).tapForMana(NAME, { sacrifice: NAME })).toThrow();
  });
});

describe('Glass-Cast Heart', () => {
  const heart = real('Glass-Cast Heart');
  const NAME = heart.name;
  const MAKE = 'SYNTHETIC Blood Bank'; // Create N Blood tokens.
  const makeTokens = (word: string, label: string) =>
    parsed(label, 'Sorcery', `Create ${word} Blood tokens.`, { manaCost: '{0}' });
  const BANK13 = `${MAKE} 13`;
  const BANK12 = `${MAKE} 12`;
  const BANK14 = `${MAKE} 14`;
  const bank13 = makeTokens('thirteen', BANK13);
  const bank12 = makeTokens('twelve', BANK12);
  const bank14 = makeTokens('fourteen', BANK14);
  const VAMP = 'SYNTHETIC Blood Heart Vampire';
  const vamp = parsed(VAMP, 'Creature — Vampire', '', { power: '2', toughness: '2' });

  const make = (seats: 2 | 3 | 4, bank: string) => {
    const b = scenario({ seats })
      .define(heart)
      .define(bank13)
      .define(bank12)
      .define(bank14)
      .define(vamp)
      .at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .battlefield(VAMP)
      .hand(bank)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1) b.seat(s as 1 | 2 | 3).library(...FILLER);
    const g = b.build();
    g.act(0).cast(bank, { pay: true });
    g.passAll();
    return g;
  };
  const blood = (g: ReturnType<typeof make>) =>
    g.state.battlefield
      .map((id) => g.state.objects[id])
      .filter((o) => (o?.token ?? null)?.characteristics.name === 'Blood');

  test('the card is valid', () => {
    expect(validateCard(heart)).toEqual([]);
  });

  test('{B}{B}, {T}, sacrifice it and thirteen Blood tokens: each opponent loses 13 life and you gain 13 life, at 2, 3 and 4 seats', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = make(seats, BANK13);
      expect(blood(g)).toHaveLength(13);
      g.act(0).activate(NAME, { ability: 2, pay: true });
      g.passAll();
      g.expect.zone(NAME, 'graveyard', { seat: 0 });
      expect(blood(g)).toHaveLength(0);
      g.expect.life(0, 53);
      for (let s = 1; s < seats; s += 1) g.expect.life(s as 1 | 2 | 3, 27);
      g.expect.invariants();
    }
  });

  test('with fourteen Blood tokens the player chooses thirteen of them; the other one stays', () => {
    const g = make(2, BANK14);
    expect(blood(g)).toHaveLength(14);
    g.act(0).activate(NAME, { ability: 2, pay: true });
    g.expect.pending('choosePermanent', 0);
    const picked = blood(g)
      .slice(0, 13)
      .map((o) => o?.id ?? '');
    g.act(0).choosePermanents(...picked);
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    expect(blood(g)).toHaveLength(1);
    g.expect.life(0, 53);
    g.expect.life(1, 27);
  });

  test('twelve Blood tokens are not enough', () => {
    const g = make(2, BANK12);
    expect(blood(g)).toHaveLength(12);
    expect(() => g.act(0).activate(NAME, { ability: 2, pay: true })).toThrow();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    expect(blood(g)).toHaveLength(12);
  });
});
