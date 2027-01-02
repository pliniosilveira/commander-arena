// Five small wordings, each played through applyAction with the text of the real cards (no override):
// 1. "When a Cartouche you control enters, return this enchantment to its owner's hand." (Trial of Zeal and the other Trials; CR 205.3h, 603.6a),
// 2. "if you gained or lost life this turn" / "As long as you've lost life this turn" (Starlit Soothsayer, Star Charter, Starseer Mentor, Essence Channeler; CR 119.3),
// 3. "if you haven't cast a spell from your hand this turn" (Wrangler of the Damned, Canyon Crab, Jem Lightfoote; CR 601.2a, 601.2i),
// 4. "..., ~ gets +1/+1, is black, and has ..." (Possessed Aven and its three siblings; CR 105.3, 613.1e),
// 5. "Put a +2/+2 counter on target Chimera creature. It gains first strike." (the four Chimeras; CR 611.2a).
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

function def(
  name: string,
  typeLine: string,
  manaCost: string,
  oracleText: string,
  pt?: [string, string],
): CardDefinition {
  const card = syntheticCard({
    name,
    typeLine,
    manaCost,
    oracleText,
    ...(pt === undefined ? {} : { power: pt[0], toughness: pt[1] }),
  });
  const imported = importCard(card, undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const TOKENS = (g: { state: Parameters<typeof getView>[0] }, name: string) =>
  getView(g.state, 0).battlefield.filter((o) => o.name === name && o.isToken).length;

describe('a Cartouche entering returns the Trial to its owner’s hand', () => {
  const trial = def(
    'Test Trial',
    'Enchantment',
    '{1}{W}',
    'When this enchantment enters, you gain 1 life.\nWhen a Cartouche you control enters, return this enchantment to its owner’s hand.',
  );
  const cartouche = def('Test Cartouche', 'Enchantment — Cartouche', '{G}', '');
  const shrine = def('Test Other Enchantment', 'Enchantment', '{G}', '');

  const game = (played: CardDefinition) =>
    scenario()
      .define(trial)
      .define(played)
      .seat(0)
      .hand(played.name)
      .battlefield('Forest', trial.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('a Cartouche does it; another enchantment does not (CR 205.3h)', () => {
    const g = game(cartouche);
    g.act(0).cast(cartouche.name, { pay: true });
    g.passAll();
    g.expect.zone(trial.name, 'hand');
    const other = game(shrine);
    other.act(0).cast(shrine.name, { pay: true });
    other.passAll();
    other.expect.zone(trial.name, 'battlefield');
  });
});

describe('life gained or lost this turn', () => {
  const soothsayer = def(
    'Test Soothsayer',
    'Creature — Bat Cleric',
    '{2}{B}',
    'Flying\nAt the beginning of your end step, if you gained or lost life this turn, you gain 2 life.',
    ['2', '2'],
  );
  const channeler = def(
    'Test Channeler',
    'Creature — Bat Cleric',
    '{1}{W}',
    'As long as you’ve lost life this turn, this creature has flying and vigilance.',
    ['2', '1'],
  );
  const base = (card: CardDefinition) =>
    scenario()
      .define(card)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain', card.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 });

  test('the end-step trigger needs the life to have changed (CR 603.4)', () => {
    const quiet = base(soothsayer).build();
    quiet.advanceTo('end');
    quiet.passAll();
    expect(getView(quiet.state, 0).seats[0]?.life).toBe(40);
    const hurt = base(soothsayer).build();
    hurt.act(0).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    hurt.passAll();
    hurt.advanceTo('end');
    hurt.passAll();
    expect(getView(hurt.state, 0).seats[0]?.life).toBe(39);
  });

  test('"as long as you’ve lost life this turn" grants the keywords only after a loss', () => {
    const g = base(channeler).build();
    g.expect.derived(channeler.name, { keywords: [] });
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.derived(channeler.name, { keywords: ['flying', 'vigilance'] });
  });
});

describe('a spell cast from the hand this turn', () => {
  const wrangler = def(
    'Test Wrangler',
    'Creature — Human Soldier',
    '{3}{W}{U}',
    'At the beginning of your end step, if you haven’t cast a spell from your hand this turn, create a 2/2 white Spirit creature token with flying.',
    ['1', '4'],
  );
  const echo = def(
    'Test Echo',
    'Instant',
    '{R}',
    'Test Echo deals 1 damage to any target.\nFlashback {R}',
  );
  const game = () =>
    scenario()
      .define(wrangler)
      .define(echo)
      .seat(0)
      .hand('Lightning Bolt')
      .graveyard(echo.name)
      .battlefield('Mountain', wrangler.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('no spell from the hand: the token; one cast: none (CR 601.2a)', () => {
    const idle = game();
    idle.advanceTo('end');
    idle.passAll();
    expect(TOKENS(idle, 'Spirit')).toBe(1);
    const busy = game();
    busy.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    busy.passAll();
    busy.advanceTo('end');
    busy.passAll();
    expect(TOKENS(busy, 'Spirit')).toBe(0);
  });

  test('a spell cast from the graveyard is not a spell from the hand (CR 601.2a)', () => {
    const g = game();
    g.act(0).cast(echo.name, { targets: [{ player: 1 }], alternative: 'flashback', pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    expect(TOKENS(g, 'Spirit')).toBe(1);
  });
});

describe('"is black" of the permanent itself', () => {
  const aven = def(
    'Test Possessed Aven',
    'Creature — Bird Soldier',
    '{3}{W}',
    'Flying\nThreshold — As long as there are seven or more cards in your graveyard, this creature gets +1/+1, is black, and has "{2}{B}, {T}: Destroy target white creature."',
    ['2', '2'],
  );
  const at = (graveyard: number) =>
    scenario()
      .define(aven)
      .seat(0)
      .battlefield(aven.name)
      .graveyard('Plains', { count: graveyard })
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();

  test('it is black, bigger and armed only with threshold (CR 105.3, 613.1e)', () => {
    const full = getView(at(7).state, 0).battlefield.find((o) => o.name === aven.name);
    expect(full?.colors).toEqual(['B']);
    expect(full?.power).toBe(3);
    const few = getView(at(6).state, 0).battlefield.find((o) => o.name === aven.name);
    expect(few?.colors).toEqual(['W']);
    expect(few?.power).toBe(2);
  });
});

describe('"It gains first strike" after a counter on the target', () => {
  const chimera = def(
    'Test Chimera',
    'Artifact Creature — Chimera',
    '{4}',
    'First strike\nSacrifice this creature: Put a +2/+2 counter on target Chimera creature. It gains first strike. (This effect lasts indefinitely.)',
    ['2', '2'],
  );
  const sibling = def('Test Sibling', 'Artifact Creature — Chimera', '{4}', 'Trample', ['2', '2']);

  test('the target gets the counter and keeps the keyword for good (CR 611.2a)', () => {
    const g = scenario()
      .define(chimera)
      .define(sibling)
      .seat(0)
      .battlefield(chimera.name, sibling.name)
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(chimera.name, { ability: 1, targets: [sibling.name] });
    g.passAll();
    g.expect.zone(chimera.name, 'graveyard');
    g.expect.counters(sibling.name, { '+2/+2': 1 });
    g.expect.derived(sibling.name, { keywords: ['trample', 'firstStrike'] });
  });
});
