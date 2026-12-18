// Glarb deck (issue 1124), group "statics": Kasmina's Transmutation, Drag to the Roots, Clement, the Worrywort and Lilypad Village (REAL Oracle text, from the issue's Scryfall
// import) read through the grammar only and played through applyAction, with SYNTHETIC stand-in creatures and spells. CR 613.1f and 613.4b (an Aura that takes the abilities
// away and sets the base power and toughness), CR 601.2f and 205.2a (a cost reduced while there are four card types in the graveyard), CR 603.2 and 202.3 (a creature entering
// returns one with lesser mana value), CR 106.6 and 605.1a (a mana ability with a spending restriction), CR 205.3m and 400.7 (one of four creature types entered this turn).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');

const KASMINA = parsed(
  "Kasmina's Transmutation",
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature loses all abilities and has base power and toughness 1/1.',
  { manaCost: '{1}{U}' },
);
const DRAG = parsed(
  'Drag to the Roots',
  'Instant',
  'Delirium — This spell costs {2} less to cast as long as there are four or more card types among cards in your graveyard.\nDestroy target nonland permanent.',
  { manaCost: '{2}{B}{G}' },
);
const CLEMENT = parsed(
  'Clement, the Worrywort',
  'Legendary Creature — Frog Druid',
  'Vigilance\nWhenever Clement or another creature you control enters, return up to one target creature you control with lesser mana value to its owner\'s hand.\nFrogs you control have "{T}: Add {G} or {U}. Spend this mana only to cast a creature spell."',
  { manaCost: '{1}{G}{U}', power: '3', toughness: '3' },
);
const LILYPAD = parsed(
  'Lilypad Village',
  'Land',
  '{T}: Add {C}.\n{T}: Add {U}. Spend this mana only to cast a creature spell.\n{U}, {T}: Surveil 2. Activate only if a Bird, Frog, Otter, or Rat entered the battlefield under your control this turn.',
);

const creature = (name: string, subtype: string, manaCost: string, text = '') =>
  parsed(name, `Creature — ${subtype}`, text, { manaCost, power: '3', toughness: '3' });
const FLYER = creature('SYNTHETIC Flyer', 'Bird', '{2}', 'Flying');
const ONE_DROP = creature('SYNTHETIC One Drop', 'Elf', '{1}');
const TWO_DROP = creature('SYNTHETIC Two Drop', 'Elf', '{2}');
const THREE_DROP = creature('SYNTHETIC Three Drop', 'Elf', '{3}');
const FROG = creature('SYNTHETIC Frog', 'Frog', '{1}');
const RAT = creature('SYNTHETIC Rat', 'Rat', '{1}');
const ELF = creature('SYNTHETIC Elf', 'Elf', '{1}');
const GROWTH = parsed(
  'SYNTHETIC Growth',
  'Instant',
  'Target creature gets +3/+3 until end of turn.',
  {
    manaCost: '{G}',
  },
);
const WINGS = parsed(
  'SYNTHETIC Wings',
  'Instant',
  'Target creature gains flying until end of turn.',
  {
    manaCost: '{U}',
  },
);
const SORCERY = parsed('SYNTHETIC Sorcery', 'Sorcery', 'Draw a card.', { manaCost: '{U}' });
const ARTIFACT = parsed('SYNTHETIC Artifact', 'Artifact', '', { manaCost: '{1}' });
const RELIC = parsed('SYNTHETIC Relic', 'Enchantment', '', { manaCost: '{1}' });
const BOUNCE = parsed(
  'SYNTHETIC Bounce',
  'Instant',
  "Return target creature to its owner's hand.",
  {
    manaCost: '{U}',
  },
);

const name = (g: ScenarioGame, id: string): string => {
  const obj = g.state.objects[id as keyof typeof g.state.objects];
  const card = obj?.card == null ? undefined : g.state.cards[obj.card];
  return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
};
const handOf = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  (g.state.seats[seat]?.hand ?? []).map((id) => name(g, id));
const graveyardOf = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  (g.state.seats[seat]?.graveyard ?? []).map((id) => name(g, id));

describe("Kasmina's Transmutation (CR 613.1f, 613.4b)", () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(KASMINA)
      .define(FLYER)
      .define(GROWTH)
      .define(WINGS)
      .seat(0)
      .hand(KASMINA.name)
      .hand(GROWTH.name)
      .hand(WINGS.name)
      .battlefield('Island', { count: 3 })
      .battlefield('Forest')
      .library(...FILLER)
      .seat(1)
      .battlefield(FLYER.name, { label: 'flyer', counters: { '+1/+1': 1 } })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the enchanted creature loses its abilities and its base power and toughness is 1/1; a counter still applies (layer 7c)', () => {
    const g = game();
    g.expect.derived('flyer', { keywords: ['flying'] });
    g.act(0).cast(KASMINA.name).targets(['flyer']).pay();
    g.passAll();
    g.expect.zone(KASMINA.name, 'battlefield');
    g.expect.derived('flyer', { keywords: [] });
    g.expect.pt('flyer', 2, 2);
    g.expect.invariants();
  });

  test('a later +3/+3 applies on top of the 1/1 (CR 613.4c, the ruling on modifying effects)', () => {
    const g = game();
    g.act(0).cast(KASMINA.name).targets(['flyer']).pay();
    g.passAll();
    g.act(0).cast(GROWTH.name).targets(['flyer']).pay();
    g.passAll();
    g.expect.pt('flyer', 5, 5);
  });

  test('an ability gained after the Aura is attached is kept (CR 613.7, the ruling)', () => {
    const g = game();
    g.act(0).cast(KASMINA.name).targets(['flyer']).pay();
    g.passAll();
    g.act(0).cast(WINGS.name).targets(['flyer']).pay();
    g.passAll();
    g.expect.derived('flyer', { keywords: ['flying'] });
  });
});

describe('Drag to the Roots (Delirium, CR 601.2f, 205.2a, 118.7a)', () => {
  // Seat 0 has {B}{G} and, in the graveyard, three card types (land, instant, sorcery), or four with an artifact.
  const game = (fourTypes: boolean, lands = 2) => {
    let b = scenario({ seats: 3 })
      .define(DRAG)
      .define(ONE_DROP)
      .define(GROWTH)
      .define(SORCERY)
      .define(ARTIFACT)
      .define(RELIC)
      .seat(0)
      .hand(DRAG.name)
      .battlefield('Swamp')
      .battlefield('Forest')
      .graveyard('Island')
      .graveyard(GROWTH.name)
      .graveyard(SORCERY.name);
    if (fourTypes) b = b.graveyard(ARTIFACT.name);
    if (lands > 2) b = b.battlefield('Swamp', { count: lands - 2 });
    return b
      .library(...FILLER)
      .seat(1)
      .battlefield(ONE_DROP.name, { label: 'mine1' })
      .library(...FILLER)
      .seat(2)
      .battlefield(RELIC.name, { label: 'relic' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('with four card types among the cards of the graveyard it costs {B}{G}: it destroys the permanent of any opponent', () => {
    const g = game(true);
    g.act(0).cast(DRAG.name).targets(['relic']).pay();
    g.passAll();
    g.expect.zone(RELIC.name, 'graveyard', { seat: 2 });
    g.expect.zone(DRAG.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with three card types it costs {2}{B}{G}: two lands cannot pay it', () => {
    const g = game(false);
    expect(() => g.act(0).cast(DRAG.name).targets(['mine1']).pay()).toThrow();
  });

  test('with three card types and four lands it is cast at full cost', () => {
    const g = game(false, 4);
    g.act(0).cast(DRAG.name).targets(['mine1']).pay();
    g.passAll();
    g.expect.zone(ONE_DROP.name, 'graveyard', { seat: 1 });
  });

  test('a land is not a legal target (nonland permanent)', () => {
    const g = game(true);
    expect(() => g.act(0).cast(DRAG.name).targets(['Swamp']).pay()).toThrow();
  });
});

describe('Clement, the Worrywort (CR 603.2, 202.3, 608.2b)', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(CLEMENT)
      .define(ONE_DROP)
      .define(TWO_DROP)
      .define(THREE_DROP)
      .define(FROG)
      .define(SORCERY)
      .seat(0)
      .hand(CLEMENT.name)
      .hand(THREE_DROP.name)
      .hand(SORCERY.name)
      .battlefield(ONE_DROP.name, { label: 'one' })
      .battlefield(TWO_DROP.name, { label: 'two' })
      .battlefield('Forest', { count: 2 })
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .battlefield(ONE_DROP.name, { label: 'theirs' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Clement entering returns a creature you control with lesser mana value to its owner’s hand', () => {
    const g = game();
    g.act(0).cast(CLEMENT.name, { pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('two');
    g.passAll();
    expect(handOf(g, 0)).toContain(TWO_DROP.name);
    g.expect.zone(CLEMENT.name, 'battlefield');
    g.expect.invariants();
  });

  test('a creature of an opponent is not a legal target', () => {
    const g = game();
    g.act(0).cast(CLEMENT.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseTargets('theirs')).toThrow();
  });

  test('another creature entering compares with its own mana value: a 3-drop may return the 2-drop, not Clement (3)', () => {
    const g = scenario()
      .define(CLEMENT)
      .define(TWO_DROP)
      .define(THREE_DROP)
      .seat(0)
      .hand(THREE_DROP.name)
      .battlefield(CLEMENT.name)
      .battlefield(TWO_DROP.name, { label: 'two' })
      .battlefield('Forest', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(THREE_DROP.name, { pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    expect(() => g.act(0).chooseTargets(CLEMENT.name)).toThrow();
    g.act(0).chooseTargets('two');
    g.passAll();
    expect(handOf(g, 0)).toEqual([TWO_DROP.name]);
    g.expect.zone(CLEMENT.name, 'battlefield');
  });

  test('up to one: no target may be chosen', () => {
    const g = game();
    g.act(0).cast(CLEMENT.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(ONE_DROP.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(TWO_DROP.name, 'battlefield');
  });

  test('Frogs you control tap for {G} or {U}, spent only on a creature spell (CR 106.6)', () => {
    const g = scenario()
      .define(CLEMENT)
      .define(FROG)
      .define(SORCERY)
      .define(ONE_DROP)
      .seat(0)
      .hand(SORCERY.name)
      .hand(ONE_DROP.name)
      .battlefield(CLEMENT.name)
      .battlefield(FROG.name, { label: 'frog' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).tapForMana('frog', { color: 'U' });
    expect(() => g.act(0).cast(SORCERY.name).pay()).toThrow();
    g.act(0).cast(ONE_DROP.name).pay();
    g.passAll();
    g.expect.zone(ONE_DROP.name, 'battlefield');
  });

  test('vigilance', () => {
    const g = game();
    g.act(0).cast(CLEMENT.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.derived(CLEMENT.name, { keywords: ['vigilance'] });
  });
});

describe('Lilypad Village (CR 205.3m, 400.7, 602.5b, 701.25a)', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(LILYPAD)
      .define(FROG)
      .define(RAT)
      .define(ELF)
      .define(BOUNCE)
      .seat(0)
      .hand(FROG.name)
      .hand(RAT.name)
      .hand(ELF.name)
      .hand(BOUNCE.name)
      .battlefield(LILYPAD.name, { label: 'village' })
      .battlefield('Island', { label: 'i1' })
      .battlefield('Island', { label: 'i2' })
      .battlefield('Island', { label: 'i3' })
      .battlefield('Island', { label: 'i4' })
      .library('Island', { label: 'a' })
      .library('Forest', { label: 'b' })
      .library(...FILLER)
      .seat(1)
      .hand(FROG.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const surveil = (g: ScenarioGame) => g.act(0).activate('village', { pay: true });
  // The creature spells are paid with an Island, so the village stays untapped.
  const castWithIsland = (g: ScenarioGame, card: string, island: string) => {
    g.act(0).tapForMana(island);
    g.act(0).cast(card).pay();
    g.passAll();
  };

  test('cannot be activated before one of the four creature types entered under your control this turn', () => {
    const g = game();
    expect(() => surveil(g)).toThrow();
  });

  test('a creature of another type entering does not allow it', () => {
    const g = game();
    castWithIsland(g, ELF.name, 'i1');
    expect(() => surveil(g)).toThrow();
  });

  test('once a Frog entered under your control: {U}, {T}: surveil 2', () => {
    const g = game();
    castWithIsland(g, FROG.name, 'i1');
    surveil(g);
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: ['a'], other: ['b'] });
    expect(graveyardOf(g, 0)).toContain('Forest');
    g.expect.invariants();
  });

  test('a Rat counts as well, and it still counts after it left the battlefield (the ruling)', () => {
    const g = game();
    castWithIsland(g, RAT.name, 'i1');
    g.act(0).tapForMana('i2');
    g.act(0).cast(BOUNCE.name).targets([RAT.name]).pay();
    g.passAll();
    expect(handOf(g, 0)).toContain(RAT.name);
    surveil(g);
    g.passAll();
    g.expect.pending('arrangeCards', 0);
  });

  test('a Frog that entered under an opponent’s control does not count', () => {
    const g = scenario()
      .define(LILYPAD)
      .define(FROG)
      .seat(0)
      .battlefield(LILYPAD.name, { label: 'village' })
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .hand(FROG.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(FROG.name, { pay: true });
    g.passAll();
    g.expect.zone(FROG.name, 'battlefield', { seat: 1 });
    expect(() => surveil(g)).toThrow();
  });

  test('its mana abilities: {C}, or {U} spent only on a creature spell (CR 106.6)', () => {
    const g = scenario()
      .define(LILYPAD)
      .define(FROG)
      .define(BOUNCE)
      .seat(0)
      .hand(FROG.name)
      .hand(BOUNCE.name)
      .battlefield(LILYPAD.name, { label: 'village' })
      .battlefield(FROG.name, { label: 'frog' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).tapForMana('village', { ability: 1 });
    expect(() => g.act(0).cast(BOUNCE.name).targets(['frog']).pay()).toThrow();
    g.act(0).cast(FROG.name).pay();
    g.passAll();
    g.expect.zone(FROG.name, 'battlefield', { count: 2 });
  });

  test('{T}: Add {C}', () => {
    const g = scenario()
      .define(LILYPAD)
      .define(ARTIFACT)
      .seat(0)
      .hand(ARTIFACT.name)
      .battlefield(LILYPAD.name, { label: 'village' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).tapForMana('village', { ability: 0 });
    g.act(0).cast(ARTIFACT.name).pay();
    g.passAll();
    g.expect.zone(ARTIFACT.name, 'battlefield');
  });
});

describe('what is not read', () => {
  const unsupported = (typeLine: string, text: string) =>
    parseOnly(
      syntheticCard({ name: 'SYNTHETIC Unread', typeLine, oracleText: text, manaCost: '{3}' }),
    ).support.status;

  test('"with lesser mana value" outside a trigger of a permanent entering or dying is refused', () => {
    expect(
      unsupported(
        'Creature — Elf',
        "Whenever SYNTHETIC Unread attacks, return up to one target creature you control with lesser mana value to its owner's hand.",
      ),
    ).toBe('unsupported');
  });

  test('"each creature with lesser mana value" is refused, not read without the comparison', () => {
    expect(
      unsupported(
        'Creature — Elf',
        "When SYNTHETIC Unread enters, return each creature you control with lesser mana value to its owner's hand.",
      ),
    ).toBe('unsupported');
  });
});
