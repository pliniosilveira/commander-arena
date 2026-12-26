// Top 1500, group 3: Kiki-Jiki, Sneak Attack, Adagia and Herd Heirloom. REAL cards of the golden corpus read through the grammar only, played through applyAction on three and four seats.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
function real(name: string) {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
}

const KIKI = real('Kiki-Jiki, Mirror Breaker');
const SNEAK = real('Sneak Attack');
const ADAGIA = real('Adagia, Windswept Bastion');
const HEIRLOOM = real('Herd Heirloom');

const BEAR = parsed('SYNTHETIC Quiet Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
const HERO = parsed('SYNTHETIC Quiet Hero', 'Legendary Creature — Human', '', {
  power: '3',
  toughness: '3',
});
const IDOL = parsed('SYNTHETIC Quiet Idol', 'Artifact', '');
const FILLER = ['Forest', 'Forest', 'Forest', 'Forest'] as const;

const abilityIndex = (g: ReturnType<typeof table>) => {
  const action = g
    .legalActions(0)
    .filter((a) => a.kind === 'activate')
    .map((a) => (a as { abilityIndex: number }).abilityIndex);
  return Math.max(...action);
};

describe('supported', () => {
  test.each([KIKI, SNEAK, ADAGIA, HEIRLOOM])('$definition.name', (card) => {
    expect(card.support.status).toBe('supported');
    expect(card.support.unparsed).toEqual([]);
    expect(validateCard(card.definition)).toEqual([]);
  });
});

function table(seats: 3 | 4, mine: string[], hand: string[] = []) {
  let b = scenario({ seats })
    .define(KIKI.definition)
    .define(SNEAK.definition)
    .define(ADAGIA.definition)
    .define(BEAR)
    .define(HERO)
    .define(IDOL)
    .seat(0)
    .library(...FILLER)
    .hand(...hand)
    .battlefield(...mine)
    .seat(1)
    .library(...FILLER)
    .battlefield(BEAR.name)
    .seat(2)
    .library(...FILLER);
  if (seats === 4) b = b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const tokens = (g: ReturnType<typeof table>) =>
  Object.values(g.state.objects).filter((o) => o.card === null && o.zone === 'battlefield');

describe('Kiki-Jiki, Mirror Breaker (CR 707.2, 707.9a, 603.7)', () => {
  test.each([3, 4] as const)(
    '%i seats: a hasty copy that is sacrificed at the end step',
    (seats) => {
      const g = table(seats, [KIKI.definition.name, BEAR.name]);
      g.act(0).activate(KIKI.definition.name, { targets: [{ name: BEAR.name, seat: 0 }] });
      g.passAll();
      expect(tokens(g)).toHaveLength(1);
      g.advanceTo('end');
      g.passAll();
      expect(tokens(g)).toHaveLength(0);
      g.expect.zone(KIKI.definition.name, 'battlefield');
    },
  );

  test('a legendary creature, or an opponent’s, is no target', () => {
    const g = table(3, [KIKI.definition.name, HERO.name]);
    expect(() => g.act(0).activate(KIKI.definition.name, { targets: [HERO.name] })).toThrow();
    expect(() =>
      g.act(0).activate(KIKI.definition.name, { targets: [{ name: BEAR.name, seat: 1 }] }),
    ).toThrow();
  });
});

describe('Sneak Attack (CR 603.7, 603.7c, 608.2c)', () => {
  test.each([3, 4] as const)('%i seats: the creature has haste and is sacrificed', (seats) => {
    const g = table(seats, [SNEAK.definition.name, 'Mountain'], [HERO.name]);
    g.act(0).activate(SNEAK.definition.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(HERO.name);
    g.passAll();
    g.expect.zone(HERO.name, 'battlefield');
    g.expect.derived(HERO.name, { keywords: ['haste'] });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(HERO.name, 'graveyard');
  });

  test('with no creature card put onto the battlefield, nothing is sacrificed', () => {
    const g = table(3, [SNEAK.definition.name, 'Mountain'], []);
    g.act(0).activate(SNEAK.definition.name, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(SNEAK.definition.name, 'battlefield');
  });
});

describe('Adagia, Windswept Bastion (CR 707.9b, 205.4a, 721)', () => {
  test.each([3, 4] as const)('%i seats: a legendary copy of an artifact at station 12', (seats) => {
    let b = scenario({ seats }).define(ADAGIA.definition).define(IDOL);
    b = b
      .seat(0)
      .library(...FILLER)
      .battlefield(ADAGIA.definition.name, { counters: { charge: 12 } })
      .battlefield(IDOL.name, 'Plains', 'Plains', 'Plains', 'Plains');
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).activate(ADAGIA.definition.name, {
      ability: abilityIndex(g),
      targets: [IDOL.name],
      pay: true,
    });
    g.passAll();
    const copy = Object.values(g.state.objects).find(
      (o) => o.card === null && o.zone === 'battlefield',
    );
    expect(copy).toBeDefined();
    // The copy is legendary while the original is not: both stay (CR 704.5j).
    g.expect.zone(IDOL.name, 'battlefield');
  });
});

const GIANT = parsed('SYNTHETIC Quiet Giant', 'Creature — Giant', '', {
  power: '4',
  toughness: '4',
});

describe('Herd Heirloom (CR 611.2a, 613.1f, 514.2, 702.19)', () => {
  function heirloom(seats: 3 | 4) {
    let b = scenario({ seats }).define(HEIRLOOM.definition).define(GIANT).define(BEAR);
    b = b
      .seat(0)
      .library(...FILLER)
      .battlefield(HEIRLOOM.definition.name, GIANT.name, BEAR.name);
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test.each([3, 4] as const)('%i seats: trample and a draw on combat damage', (seats) => {
    const g = heirloom(seats);
    g.act(0).activate(HEIRLOOM.definition.name, { ability: 1, targets: [GIANT.name] });
    g.passAll();
    g.expect.derived(GIANT.name, { keywords: ['trample'] });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: GIANT.name, target: { player: 2 } }]);
    g.advanceTo('postcombatMain');
    g.expect.life(2, 36);
    g.expect.handSize(0, 1);
    g.advanceTo('upkeep');
    g.expect.derived(GIANT.name, { keywords: [] });
  });

  test('a creature with power less than 4 is no target', () => {
    const g = heirloom(3);
    expect(() =>
      g.act(0).activate(HEIRLOOM.definition.name, { ability: 1, targets: [BEAR.name] }),
    ).toThrow();
  });
});

const GUIDE = real('Guide of Souls');

describe('Guide of Souls (CR 122.1b, 603.12, 107.14)', () => {
  function souls(seats: 3 | 4, energy: number) {
    let b = scenario({ seats }).define(GUIDE.definition).define(GIANT);
    b = b
      .seat(0)
      .energy(energy)
      .library(...FILLER)
      .battlefield(GUIDE.definition.name, GIANT.name);
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('read', () => {
    expect(GUIDE.support.status).toBe('supported');
    expect(validateCard(GUIDE.definition)).toEqual([]);
  });

  test.each([3, 4] as const)('%i seats: paying three energy makes a flying Angel', (seats) => {
    const g = souls(seats, 4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: GIANT.name, target: { player: 1 } },
      { attacker: GUIDE.definition.name, target: { player: 2 } },
    ]);
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseTargets(GIANT.name);
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.counters(GIANT.name, { '+1/+1': 2, flying: 1 });
    g.expect.derived(GIANT.name, { keywords: ['flying'], subtypes: ['Giant', 'Angel'] });
    g.expect.pt(GIANT.name, 6, 6);
  });

  test('declined, or with too little energy, nothing happens', () => {
    const g = souls(3, 4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: GIANT.name, target: { player: 1 } }]);
    g.passAll();
    g.act(0).decline();
    g.expect.energy(0, 4);
    const poor = souls(3, 2);
    poor.advanceTo('declareAttackers', { attack: false });
    poor.act(0).declareAttackers([{ attacker: GIANT.name, target: { player: 1 } }]);
    poor.advanceTo('postcombatMain');
    poor.expect.energy(0, 2);
    poor.expect.counters(GIANT.name, {});
  });
});

const ANIM = real('Anim Pakal, Thousandth Moon');
const GNOME = parsed('SYNTHETIC Quiet Gnome', 'Creature — Gnome', '', {
  power: '1',
  toughness: '1',
});
const BOLT = parsed('SYNTHETIC Quiet Bolt', 'Instant', 'Destroy target creature.', {
  manaCost: '{0}',
});

describe('Anim Pakal (CR 508.4, 603.2c, 608.2h)', () => {
  function anim(seats: 3 | 4, mine: string[], counters: Record<string, number> = {}) {
    let b = scenario({ seats }).define(ANIM.definition).define(GNOME).define(BEAR).define(BOLT);
    b = b
      .seat(0)
      .library(...FILLER)
      .battlefield(mine[0] as string, { counters })
      .battlefield(...mine.slice(1));
    b = b
      .seat(1)
      .library(...FILLER)
      .hand(BOLT.name)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }
  const gnomes = (g: ReturnType<typeof anim>) =>
    Object.values(g.state.objects).filter((o) => o.card === null && o.zone === 'battlefield');

  test('read', () => {
    expect(ANIM.support.status).toBe('supported');
    expect(validateCard(ANIM.definition)).toEqual([]);
  });

  test.each([3, 4] as const)('%i seats: a counter, then that many attacking Gnomes', (seats) => {
    const g = anim(seats, [ANIM.definition.name, BEAR.name]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
    g.pass(0);
    for (let i = 1; i < seats; i += 1) g.pass(i as 1 | 2 | 3);
    g.expect.counters(ANIM.definition.name, { '+1/+1': 1 });
    // The controller chooses what each Gnome attacks.
    g.expect.pending('chooseOption', 0);
    const pending = g.state.pending as unknown as { options: string[] };
    g.act(0).chooseOption(pending.options.at(-1) as string);
    expect(gnomes(g)).toHaveLength(1);
  });

  test('if it left the battlefield, its last counters make the Gnomes (CR 608.2h)', () => {
    const g = anim(3, [ANIM.definition.name, BEAR.name], { '+1/+1': 2 });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
    g.act(0).pass();
    g.act(1).cast(BOLT.name, { targets: [ANIM.definition.name], pay: true });
    g.passAll();
    for (let i = 0; i < 4 && g.state.pending?.kind === 'chooseOption'; i += 1) {
      g.act(0).chooseOption(
        (g.state.pending as unknown as { options: string[] }).options[0] as string,
      );
    }
    g.passAll();
    g.expect.zone(ANIM.definition.name, 'graveyard');
    expect(gnomes(g)).toHaveLength(2);
  });

  test('attacking with Gnomes only does not trigger', () => {
    const g = anim(3, [ANIM.definition.name, GNOME.name]);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: GNOME.name, target: { player: 1 } }]);
    g.passAll();
    g.expect.counters(ANIM.definition.name, {});
    expect(gnomes(g)).toHaveLength(0);
  });
});

const KARLACH = real('Karlach, Fury of Avernus');

describe('Karlach (CR 500.8, 505.1a, 611.2c)', () => {
  test('read', () => {
    expect(KARLACH.support.status).toBe('supported');
    expect(validateCard(KARLACH.definition)).toEqual([]);
  });

  test.each([3, 4] as const)('%i seats: untap, first strike and one more combat', (seats) => {
    let b = scenario({ seats }).define(KARLACH.definition).define(BEAR);
    b = b
      .seat(0)
      .library(...FILLER)
      .battlefield(KARLACH.definition.name, BEAR.name);
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    // Karlach stays home: she need not attack.
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
    g.expect.tapped(BEAR.name, true);
    g.passAll();
    g.expect.tapped(BEAR.name, false);
    g.expect.derived(BEAR.name, { keywords: ['firstStrike'] });
    g.advanceTo('endOfCombat');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 2 } }]);
    g.passAll();
    // The second combat phase: no untap, and no third combat.
    g.expect.tapped(BEAR.name, true);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 38);
    g.expect.life(2, 38);
  });
});

const KEDISS = real('Kediss, Emberclaw Familiar');

describe('Kediss (CR 903.3, 120.3, 510.2)', () => {
  function kediss(seats: 3 | 4) {
    let b = scenario({ seats }).define(KEDISS.definition).define(HERO).define(BEAR);
    b = b
      .seat(0)
      .library(...FILLER)
      .battlefield(KEDISS.definition.name)
      .battlefield(HERO.name, { commander: true })
      .battlefield(BEAR.name);
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('read', () => {
    expect(KEDISS.support.status).toBe('supported');
    expect(validateCard(KEDISS.definition)).toEqual([]);
  });

  test.each([3, 4] as const)('%i seats: each other opponent takes the same damage', (seats) => {
    const g = kediss(seats);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: HERO.name, target: { player: 1 } }]);
    g.advanceTo('postcombatMain');
    g.expect.life(0, 40);
    for (let seat = 1; seat < seats; seat += 1) g.expect.life(seat as 1 | 2 | 3, 37);
    // Only the combat damage is commander damage (CR 903.10a).
    g.expect.commanderDamage(2, HERO.name, 0);
  });

  test('a creature that is no commander deals its damage to one player only', () => {
    const g = kediss(3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 38);
    g.expect.life(2, 40);
  });
});

const KAMBAL = real('Kambal, Profiteering Mayor');
const SWARM = parsed(
  'SYNTHETIC Quiet Swarm',
  'Instant',
  'Create two 1/1 green Saproling creature tokens.',
  { manaCost: '{0}' },
);
const WRATH = parsed('SYNTHETIC Quiet Wrath', 'Instant', 'Destroy all creatures.', {
  manaCost: '{0}',
});

describe('Kambal (CR 603.2c, 608.2h, 707.2)', () => {
  function kambal(seats: 3 | 4) {
    let b = scenario({ seats }).define(KAMBAL.definition).define(SWARM).define(WRATH);
    b = b
      .seat(0)
      .library(...FILLER)
      .hand(WRATH.name)
      .battlefield(KAMBAL.definition.name);
    b = b
      .seat(1)
      .library(...FILLER)
      .hand(SWARM.name, SWARM.name);
    b = b.seat(2).library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }
  const tokensOf = (g: ReturnType<typeof kambal>, seat: number) =>
    Object.values(g.state.objects).filter(
      (o) => o.card === null && o.zone === 'battlefield' && o.owner === seat,
    );

  test('read', () => {
    expect(KAMBAL.support.status).toBe('supported');
    expect(validateCard(KAMBAL.definition)).toEqual([]);
  });

  test.each([3, 4] as const)('%i seats: tapped copies, a drain, and only once a turn', (seats) => {
    const g = kambal(seats);
    g.act(0).pass();
    g.act(1).cast(`${SWARM.name}[0]`, { pay: true });
    g.passAll();
    expect(tokensOf(g, 1)).toHaveLength(2);
    const mine = tokensOf(g, 0);
    expect(mine).toHaveLength(2);
    expect(mine.every((o) => o.tapped)).toBe(true);
    // The two copies entered together: one drain (CR 603.2c).
    g.expect.life(0, 41);
    for (let seat = 1; seat < seats; seat += 1) g.expect.life(seat as 1 | 2 | 3, 39);
    g.act(0).pass();
    g.act(1).cast(SWARM.name, { pay: true });
    g.passAll();
    expect(tokensOf(g, 1)).toHaveLength(4);
    expect(tokensOf(g, 0)).toHaveLength(2);
  });

  test('a token that left before the ability resolves is still copied (CR 608.2h)', () => {
    const g = kambal(3);
    g.act(0).pass();
    g.act(1).cast(`${SWARM.name}[0]`, { pay: true });
    g.pass(1);
    g.pass(2);
    g.pass(0);
    // The tokens are on the battlefield and the ability is on the stack: destroy every creature, Kambal too.
    g.act(0).cast(WRATH.name, { pay: true });
    g.passAll();
    expect(tokensOf(g, 1)).toHaveLength(0);
    expect(tokensOf(g, 0)).toHaveLength(2);
  });
});

const SAKASHIMA = real('Sakashima of a Thousand Faces');

describe('Sakashima of a Thousand Faces (CR 614.12, 707.2, 707.9a, 704.5j)', () => {
  function sakashima(seats: 3 | 4, mine: string[]) {
    let b = scenario({ seats }).define(SAKASHIMA.definition).define(HERO).define(BEAR);
    b = b
      .seat(0)
      .library(...FILLER)
      .hand(SAKASHIMA.definition.name)
      .battlefield('Island', 'Island', 'Island', 'Island', ...mine);
    b = b
      .seat(1)
      .library(...FILLER)
      .battlefield(BEAR.name);
    b = b.seat(2).library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }
  const onBattlefield = (g: ReturnType<typeof sakashima>) =>
    g.state.battlefield.filter((id) => g.state.objects[id]?.controller === 0).length;

  test('read', () => {
    expect(SAKASHIMA.support.status).toBe('supported');
    expect(validateCard(SAKASHIMA.definition)).toEqual([]);
  });

  test.each([3, 4] as const)(
    '%i seats: a copy of your legendary creature, and both stay with no legend rule',
    (seats) => {
      const g = sakashima(seats, [HERO.name]);
      g.act(0).cast(SAKASHIMA.definition.name, { pay: true });
      g.passAll();
      const pending = g.state.pending;
      // Only the creature you control may be copied.
      expect(pending).toMatchObject({ kind: 'choosePermanent', seat: 0, min: 0 });
      expect((pending as { legal: readonly unknown[] }).legal).toHaveLength(1);
      g.act(0).choosePermanents(HERO.name);
      g.passAll();
      // Two permanents named Quiet Hero, both legendary, and the four Islands.
      expect(onBattlefield(g)).toBe(6);
      const copies = g.state.battlefield.filter(
        (id) => g.state.objects[id]?.controller === 0 && g.state.objects[id]?.card !== null,
      );
      expect(copies).toHaveLength(6);
      // The copy has Sakashima's partner besides what it copied (CR 707.9a).
      g.expect.derived(`${HERO.name}[1]`, { keywords: ['partner'], supertypes: ['legendary'] });
    },
  );

  test('with no other creature of yours it enters as itself', () => {
    const g = sakashima(3, []);
    g.act(0).cast(SAKASHIMA.definition.name, { pay: true });
    g.passAll();
    g.expect.zone(SAKASHIMA.definition.name, 'battlefield');
    g.expect.derived(SAKASHIMA.definition.name, { keywords: ['partner'] });
  });
});

const WINGS = parsed(
  'SYNTHETIC Quiet Wings',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature has flying.',
);

describe('the rulings of Adagia and Guide of Souls', () => {
  test('a copy of an Aura asks what it enchants (CR 303.4f)', () => {
    let b = scenario({ seats: 3 })
      .define(ADAGIA.definition)
      .define(WINGS)
      .define(BEAR)
      .define(GIANT);
    b = b
      .seat(0)
      .library(...FILLER)
      .battlefield(ADAGIA.definition.name, { counters: { charge: 12 } })
      .battlefield(BEAR.name, GIANT.name, 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(WINGS.name, { attachedTo: BEAR.name });
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).activate(ADAGIA.definition.name, {
      // The first of the two: with creatures to tap, station is offered too.
      ability: 3,
      targets: [WINGS.name],
      pay: true,
    });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 0 });
    g.act(0).choosePermanents(GIANT.name);
    g.expect.derived(GIANT.name, { keywords: ['flying'] });
  });

  test('the Angel type lasts after the turn', () => {
    let b = scenario({ seats: 3 }).define(GUIDE.definition).define(GIANT);
    b = b
      .seat(0)
      .energy(3)
      .library(...FILLER)
      .battlefield(GUIDE.definition.name, GIANT.name);
    b = b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: GIANT.name, target: { player: 1 } }]);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.advanceTo('upkeep');
    g.expect.derived(GIANT.name, { subtypes: ['Giant', 'Angel'] });
  });
});
