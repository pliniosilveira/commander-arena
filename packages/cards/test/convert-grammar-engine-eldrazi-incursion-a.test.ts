// The Eldrazi Incursion deck (issue 115), group A: restricted mana and mana abilities. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on three and four seats: Cascading Cataracts ("{5}, {T}: Add five mana in any combination of colors.", CR 106.1b, 605.3b) and Ruins of
// Oran-Rief ("{T}: Put a +1/+1 counter on target colorless creature that entered this turn.", CR 105.2c, 400.7, 115.1) and Eldrazi Temple ("{T}: Add {C}{C}. Spend this mana only to
// cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.", CR 106.6, 105.2c, 109.2, 702.114a) and Corrupted Crossroads ("{T}, Pay 1 life: Add one mana of any color.
// Spend this mana only to cast a spell with devoid.", CR 106.6, 702.114a, 119.4).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const CATARACTS = real('Cascading Cataracts');
const RUINS = real('Ruins of Oran-Rief');
const TEMPLE = real('Eldrazi Temple');
const CROSSROADS = real('Corrupted Crossroads');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([CATARACTS, RUINS, TEMPLE, CROSSROADS])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Cascading Cataracts: a mana ability of five mana in any combination of colors, for {5} and {T}', () => {
    const abilities = CATARACTS.card.definition.faces[0]?.abilities ?? [];
    expect(abilities.filter((a) => a.kind === 'mana')).toMatchObject([
      { production: { kind: 'fixed', mana: ['C'] } },
      {
        cost: [{ kind: 'mana', symbols: ['5'] }, { kind: 'tap' }],
        production: { kind: 'anyCombination', count: 5 },
      },
    ]);
  });

  test('Ruins of Oran-Rief: a +1/+1 counter on a target colorless creature that entered this turn', () => {
    const activated = RUINS.card.definition.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      cost: [{ kind: 'tap' }],
      targets: [
        {
          what: {
            kind: 'object',
            filter: { types: ['creature'], colorless: true, enteredThisTurn: true },
          },
        },
      ],
      effect: { kind: 'addCounters', counter: '+1/+1', count: 1 },
    });
  });
});

describe('Eldrazi Temple: the restriction it lowers to', () => {
  test('colorless Eldrazi spells and the abilities of colorless Eldrazi permanents', () => {
    const abilities = TEMPLE.card.definition.faces[0]?.abilities ?? [];
    expect(abilities).toMatchObject([
      { kind: 'mana', production: { kind: 'fixed', mana: ['C'] } },
      {
        kind: 'mana',
        production: { kind: 'fixed', mana: ['C', 'C'] },
        spendOnly: {
          colorless: true,
          subtypes: ['Eldrazi'],
          alsoAbilities: true,
          abilitiesOfPermanents: true,
        },
      },
    ]);
  });
});

describe('Corrupted Crossroads: the restriction it lowers to', () => {
  test('one mana of any color for {T} and 1 life, spent only on a spell with devoid', () => {
    const abilities = CROSSROADS.card.definition.faces[0]?.abilities ?? [];
    expect(abilities).toMatchObject([
      { kind: 'mana', production: { kind: 'fixed', mana: ['C'] } },
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'payLife', amount: 1 }],
        production: { kind: 'anyColor' },
        spendOnly: { devoid: true },
      },
    ]);
  });
});

describe('Cascading Cataracts (CR 106.1b, 605.3b)', () => {
  const NAME = CATARACTS.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats }).define(CATARACTS.card.definition);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    return b
      .seat(0)
      .battlefield(NAME)
      .pool({ C: 5 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('the five mana are any combination of colors the player names', () => {
    const g = table(4);
    g.act(0).tapForMana(NAME, { ability: 2, combination: 'WUBRR' });
    g.expect.pool(0, { W: 1, U: 1, B: 1, R: 2 });
    g.expect.invariants();
  });

  test('all five of one color', () => {
    const g = table(3);
    g.act(0).tapForMana(NAME, { ability: 2, combination: 'GGGGG' });
    g.expect.pool(0, { G: 5 });
  });

  test('not four mana, not six, and never colorless (CR 106.1b: colorless is not a color)', () => {
    const g = table(4);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBR' }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBRGG' }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBRC' }).ok).toBe(false);
  });
});

describe('Ruins of Oran-Rief (CR 105.2c, 400.7, 115.1)', () => {
  const NAME = RUINS.golden.name;
  const fresh = parsed('SYNTHETIC Eldrazi A Construct', 'Artifact Creature — Construct', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const old = parsed('SYNTHETIC Eldrazi A Old Construct', 'Artifact Creature — Construct', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const flash = parsed(
    'SYNTHETIC Eldrazi A Flash Construct',
    'Artifact Creature — Construct',
    'Flash',
    {
      manaCost: '{1}',
      power: '1',
      toughness: '1',
    },
  );
  const bear = parsed('SYNTHETIC Eldrazi A Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(RUINS.card.definition)
      .define(fresh)
      .define(old)
      .define(flash)
      .define(bear);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).hand(fresh.name, bear.name).battlefield(NAME).battlefield(old.name).pool({ G: 2 });
    b.seat(1).hand(flash.name).battlefield('Forest');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('a colorless creature cast this turn gets the counter, the one that was already there does not', () => {
    const g = table(4);
    g.act(0).cast(fresh.name, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { targets: [fresh.name] });
    g.passAll();
    g.expect.counters(fresh.name, { '+1/+1': 1 });
    g.expect.counters(old.name, {});
    g.expect.invariants();
  });

  test('no creature entered this turn: no legal target, so the ability cannot be activated (CR 602.2b, 601.2c)', () => {
    const g = table(3);
    expect(g.act(0).try.activate(NAME).ok).toBe(false);
  });

  test('a colored creature that entered this turn is not a legal target (CR 105.2c)', () => {
    const g = table(3);
    g.act(0).cast(bear.name, { pay: true });
    g.passAll();
    expect(g.act(0).try.activate(NAME).ok).toBe(false);
  });

  test("an opponent's colorless creature that entered this turn is a legal target", () => {
    const g = table(4);
    g.act(0).pass();
    g.act(1).cast(flash.name, { pay: true });
    g.passAll();
    g.expect.zone(flash.name, 'battlefield', { seat: 1 });
    g.expect.pending('priority', 0);
    g.act(0).activate(NAME, { targets: [flash.name] });
    g.passAll();
    g.expect.counters(flash.name, { '+1/+1': 1 });
  });
});

describe('Eldrazi Temple (CR 106.6, 105.2c, 109.2, 702.114a)', () => {
  const NAME = TEMPLE.golden.name;
  const drone = parsed('SYNTHETIC Eldrazi A Drone', 'Creature — Eldrazi Drone', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const devoid = parsed('SYNTHETIC Eldrazi A Devoid Drone', 'Creature — Eldrazi Drone', 'Devoid', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const colored = parsed('SYNTHETIC Eldrazi A Green Eldrazi', 'Creature — Eldrazi', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const golem = parsed('SYNTHETIC Eldrazi A Golem', 'Artifact Creature — Golem', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const pumper = parsed(
    'SYNTHETIC Eldrazi A Pumper',
    'Creature — Eldrazi',
    '{2}: ~ gets +1/+1 until end of turn.',
    { manaCost: '{3}', power: '1', toughness: '1' },
  );
  const greenPumper = parsed(
    'SYNTHETIC Eldrazi A Green Pumper',
    'Creature — Eldrazi',
    '{2}: ~ gets +1/+1 until end of turn.',
    { manaCost: '{2}{G}', power: '1', toughness: '1', colors: ['G'] },
  );
  const returner = parsed(
    'SYNTHETIC Eldrazi A Returner',
    'Creature — Eldrazi',
    '{2}: Return ~ from your graveyard to your hand.',
    { manaCost: '{4}', power: '3', toughness: '3' },
  );
  const cycler = parsed('SYNTHETIC Eldrazi A Cycler', 'Creature — Eldrazi', 'Cycling {2}', {
    manaCost: '{4}',
    power: '3',
    toughness: '3',
  });
  const table = (
    seats: 3 | 4,
    hand: readonly string[],
    battlefield: readonly string[] = [],
    graveyard: readonly string[] = [],
  ) => {
    const b = scenario({ seats })
      .define(TEMPLE.card.definition)
      .define(drone)
      .define(devoid)
      .define(colored)
      .define(golem)
      .define(pumper)
      .define(greenPumper)
      .define(cycler)
      .define(returner);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand(...hand)
      .battlefield(NAME);
    for (const card of battlefield) b.battlefield(card);
    for (const card of graveyard) b.graveyard(card);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the two mana pay for a colorless Eldrazi spell', () => {
    const g = table(4, [drone.name]);
    g.act(0).tapForMana(NAME, { ability: 1 });
    g.expect.pool(0, { C: 2 });
    g.act(0).cast(drone.name, { pay: true });
    g.passAll();
    g.expect.zone(drone.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, {});
    g.expect.invariants();
  });

  test('an Eldrazi spell with devoid is colorless (CR 702.114a): the mana pays its generic part', () => {
    const g = table(3, [devoid.name], ['Forest']);
    g.act(0).tapForMana(NAME, { ability: 1 });
    g.act(0).cast(devoid.name, { pay: true });
    g.passAll();
    g.expect.zone(devoid.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, { C: 1 });
  });

  test('a colored Eldrazi spell and a colorless spell that is not an Eldrazi cannot take the mana', () => {
    for (const card of [colored.name, golem.name]) {
      const g = table(4, [card], ['Forest', 'Forest']);
      g.act(0).tapForMana(NAME, { ability: 1 });
      g.act(0).cast(card, { pay: true });
      g.passAll();
      g.expect.zone(card, 'battlefield', { seat: 0 });
      // The Forests paid; the restricted mana is still in the pool.
      g.expect.pool(0, { C: 2 });
    }
  });

  test('the mana pays for an ability of a colorless Eldrazi permanent', () => {
    const g = table(3, [], [pumper.name]);
    g.act(0).tapForMana(NAME, { ability: 1 });
    g.act(0).activate(pumper.name, { pay: true });
    g.passAll();
    g.expect.pool(0, {});
    g.expect.pt(pumper.name, 2, 2);
  });

  test('not for an ability of a colored Eldrazi permanent', () => {
    const g = table(3, [], [greenPumper.name]);
    g.act(0).tapForMana(NAME, { ability: 1 });
    expect(g.act(0).try.activate(greenPumper.name).ok).toBe(false);
    g.expect.pool(0, { C: 2 });
  });

  test('the ruling: not for an ability of an Eldrazi card that is not on the battlefield (cycling from the hand, CR 109.2)', () => {
    const g = table(4, [cycler.name]);
    g.act(0).tapForMana(NAME, { ability: 1 });
    expect(g.act(0).try.activate(cycler.name).ok).toBe(false);
    g.expect.pool(0, { C: 2 });
    g.expect.zone(cycler.name, 'hand', { seat: 0 });
  });

  test('the ruling: nor for an ability of an Eldrazi card in a graveyard (CR 109.2: "colorless Eldrazi" are permanents)', () => {
    const g = table(3, [], [], [returner.name]);
    g.act(0).tapForMana(NAME, { ability: 1 });
    expect(g.act(0).try.activate(returner.name).ok).toBe(false);
    g.expect.pool(0, { C: 2 });
    g.expect.zone(returner.name, 'graveyard', { seat: 0 });
  });
});

describe('Corrupted Crossroads (CR 106.6, 702.114a, 119.4)', () => {
  const NAME = CROSSROADS.golden.name;
  const devoid = parsed('SYNTHETIC Eldrazi A Devoid Scion', 'Creature — Eldrazi Drone', 'Devoid', {
    manaCost: '{G}',
    power: '1',
    toughness: '1',
    colors: ['G'],
  });
  const colorless = parsed('SYNTHETIC Eldrazi A Plain Drone', 'Creature — Eldrazi Drone', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });
  const green = parsed('SYNTHETIC Eldrazi A Green Bear', 'Creature — Bear', '', {
    manaCost: '{G}',
    power: '1',
    toughness: '1',
    colors: ['G'],
  });
  const table = (seats: 3 | 4, hand: readonly string[], battlefield: readonly string[] = []) => {
    const b = scenario({ seats })
      .define(CROSSROADS.card.definition)
      .define(devoid)
      .define(colorless)
      .define(green);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand(...hand)
      .battlefield(NAME);
    for (const card of battlefield) b.battlefield(card);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('one mana of the color named, for 1 life, pays for a spell with devoid', () => {
    const g = table(4, [devoid.name]);
    g.act(0).tapForMana(NAME, { ability: 1, color: 'G' });
    g.expect.life(0, 39);
    g.expect.pool(0, { G: 1 });
    g.act(0).cast(devoid.name, { pay: true });
    g.passAll();
    g.expect.zone(devoid.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, {});
    g.expect.invariants();
  });

  test('the ruling: a colorless spell without devoid cannot take it, nor can a colored spell', () => {
    for (const card of [colorless.name, green.name]) {
      const g = table(3, [card], ['Forest']);
      g.act(0).tapForMana(NAME, { ability: 1, color: 'G' });
      g.act(0).cast(card, { pay: true });
      g.passAll();
      g.expect.zone(card, 'battlefield', { seat: 0 });
      // The Forest paid; the restricted mana is still in the pool.
      g.expect.pool(0, { G: 1 });
    }
  });

  test('the first ability adds {C} with no life paid', () => {
    const g = table(4, []);
    g.act(0).tapForMana(NAME, { ability: 0 });
    g.expect.pool(0, { C: 1 });
    g.expect.life(0, 40);
  });
});
