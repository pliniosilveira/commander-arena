// Deck-support group G2 of issue 166 (Painbow): the real cards read by the grammar and played through applyAction on three and four seats: Obsidian Obelisk ("{T}: Add one mana of
// any color. Spend this mana only to cast a multicolored spell.", CR 106.6, 105.2b), Jenson Carthalion, Druid Exile and Mana Cannons ("Whenever you cast a multicolored spell, ...",
// CR 601.2i, 603.2, 105.2b) and Maelstrom Nexus ("The first spell you cast each turn has cascade.", CR 702.85a, 603.2).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const OBELISK = real('Obsidian Obelisk');
const JENSON = real('Jenson Carthalion, Druid Exile');
const CANNONS = real('Mana Cannons');
const NEXUS = real('Maelstrom Nexus');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([OBELISK, JENSON, CANNONS, NEXUS])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(card.support.reasons).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );
});

describe('Obsidian Obelisk (CR 106.6, 105.2b)', () => {
  const NAME = OBELISK.golden.name;
  const gold = parsed('SYNTHETIC G2 Gold Bear', 'Creature — Bear', '', {
    manaCost: '{1}{W}{B}',
    power: '2',
    toughness: '2',
    colors: ['W', 'B'],
  });
  const green = parsed('SYNTHETIC G2 Green Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const table = (seats: 3 | 4, hand: readonly string[], battlefield: readonly string[] = []) => {
    const b = scenario({ seats }).define(OBELISK.card.definition).define(gold).define(green);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand(...hand)
      .battlefield(NAME);
    for (const card of battlefield) b.battlefield(card);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('it lowers to one mana of any color that only a multicolored spell can take', () => {
    expect(OBELISK.card.definition.faces[0]?.abilities).toMatchObject([
      { kind: 'replacement' },
      { kind: 'mana', production: { kind: 'fixed', mana: ['C'] } },
      { kind: 'mana', production: { kind: 'anyColor' }, spendOnly: { multicolored: true } },
    ]);
  });

  test('validateCard: multicolored stands alone and must be true', () => {
    const face = OBELISK.card.definition.faces[0];
    if (face === undefined) throw new Error('no face');
    const withOnly = (spendOnly: object) => ({
      ...OBELISK.card.definition,
      faces: [
        {
          ...face,
          abilities: face.abilities.map((a) =>
            a.kind === 'mana' && a.production.kind === 'anyColor' ? { ...a, spendOnly } : a,
          ),
        },
      ],
    });
    expect(validateCard(withOnly({ multicolored: true, types: ['creature'] }))).not.toEqual([]);
    expect(validateCard(withOnly({ multicolored: false }))).not.toEqual([]);
    expect(validateCard(withOnly({ multicolored: true }))).toEqual([]);
  });

  test('the mana pays for a multicolored spell', () => {
    const g = table(4, [gold.name], ['Swamp', 'Plains']);
    g.act(0).tapForMana(NAME, { ability: 2, color: 'W' });
    g.act(0).cast(gold.name, { pay: true });
    g.passAll();
    g.expect.zone(gold.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, {});
    g.expect.invariants();
  });

  test('a monocolored spell cannot take it: the lands pay and the mana stays in the pool', () => {
    const g = table(3, [green.name], ['Forest', 'Forest']);
    g.act(0).tapForMana(NAME, { ability: 2, color: 'G' });
    g.act(0).cast(green.name, { pay: true });
    g.passAll();
    g.expect.zone(green.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, { G: 1 });
  });
});

describe('Mana Cannons (CR 601.2i, 603.2, 105.2b)', () => {
  const NAME = CANNONS.golden.name;
  const gold = parsed('SYNTHETIC G2 Gold Bear', 'Creature — Bear', '', {
    manaCost: '{W}{B}',
    power: '2',
    toughness: '2',
    colors: ['W', 'B'],
  });
  const tri = parsed('SYNTHETIC G2 Tri Bear', 'Creature — Bear', '', {
    manaCost: '{W}{B}{G}',
    power: '2',
    toughness: '2',
    colors: ['W', 'B', 'G'],
  });
  const green = parsed('SYNTHETIC G2 Green Bear', 'Creature — Bear', '', {
    manaCost: '{G}',
    power: '1',
    toughness: '1',
    colors: ['G'],
  });
  const table = (seats: 3 | 4, hand: readonly string[], lands: readonly string[]) => {
    const b = scenario({ seats })
      .define(CANNONS.card.definition)
      .define(gold)
      .define(tri)
      .define(green);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand(...hand)
      .battlefield(NAME, ...lands);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('it lowers to a cast trigger of multicolored spells that deals damage equal to the colors of that spell', () => {
    expect(CANNONS.card.definition.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          by: 'you',
          filter: { colorCount: { cmp: 'atLeast', value: 2 } },
        },
        effect: {
          kind: 'dealDamage',
          amount: { kind: 'colorsOf', of: { kind: 'triggerSubject' } },
        },
      },
    ]);
  });

  test('a two-color spell: 2 damage to the player aimed at, on three and four seats', () => {
    for (const seats of [3, 4] as const) {
      const g = table(seats, [gold.name], ['Plains', 'Swamp']);
      g.act(0).cast(gold.name, { pay: true });
      g.expect.pending('targets', 0);
      g.act(0).chooseTargets({ player: seats - 1 });
      g.passAll();
      g.expect.life(seats - 1, 38);
      g.expect.life(1, 40);
      g.expect.zone(gold.name, 'battlefield', { seat: 0 });
      g.expect.invariants();
    }
  });

  test('a three-color spell: 3 damage', () => {
    const g = table(4, [tri.name], ['Plains', 'Swamp', 'Forest']);
    g.act(0).cast(tri.name, { pay: true });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 37);
  });

  test('a monocolored spell does not trigger it', () => {
    const g = table(3, [green.name], ['Forest']);
    g.act(0).cast(green.name, { pay: true });
    expect(g.state.stack.length).toBe(1);
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });

  test("a multicolored spell an opponent casts does not trigger it (CR 603.2: 'you cast')", () => {
    const b = scenario({ seats: 3 }).define(CANNONS.card.definition).define(gold);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NAME);
    b.seat(1).hand(gold.name).battlefield('Plains', 'Swamp');
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.act(1).cast(gold.name, { pay: true });
    expect(g.state.stack.length).toBe(1);
    g.passAll();
    g.expect.life(0, 40);
  });
});

describe('Jenson Carthalion, Druid Exile (CR 601.2i, 603.2, 105.2b, 701.22)', () => {
  const NAME = JENSON.golden.name;
  const gold = parsed('SYNTHETIC G2 Gold Bear', 'Creature — Bear', '', {
    manaCost: '{W}{B}',
    power: '2',
    toughness: '2',
    colors: ['W', 'B'],
  });
  const rainbow = parsed('SYNTHETIC G2 Rainbow Dragon', 'Creature — Dragon', '', {
    manaCost: '{W}{U}{B}{R}{G}',
    power: '5',
    toughness: '5',
    colors: ['W', 'U', 'B', 'R', 'G'],
  });
  const green = parsed('SYNTHETIC G2 Green Bear', 'Creature — Bear', '', {
    manaCost: '{G}',
    power: '1',
    toughness: '1',
    colors: ['G'],
  });
  const table = (seats: 3 | 4, hand: readonly string[], lands: readonly string[]) => {
    const b = scenario({ seats })
      .define(JENSON.card.definition)
      .define(gold)
      .define(rainbow)
      .define(green);
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .library('Llanowar Elves', ...FILLER)
      .hand(...hand)
      .battlefield(NAME, ...lands);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('a two-color spell scries 1 and makes no Angel', () => {
    const g = table(4, [gold.name], ['Plains', 'Swamp']);
    g.act(0).cast(gold.name, { pay: true });
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: ['Llanowar Elves'] });
    g.expect.noObject('Angel');
    g.expect.invariants();
  });

  test('a spell of all five colors scries 1 and makes a 4/4 white Angel with flying and vigilance', () => {
    const g = table(3, [rainbow.name], ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);
    g.act(0).cast(rainbow.name, { pay: true });
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [], other: ['Llanowar Elves'] });
    g.expect.zone('Angel', 'battlefield', { seat: 0 });
    g.expect.pt('Angel', 4, 4);
    g.expect.invariants();
  });

  test('a monocolored spell does nothing', () => {
    const g = table(3, [green.name], ['Forest']);
    g.act(0).cast(green.name, { pay: true });
    expect(g.state.stack.length).toBe(1);
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    g.expect.noObject('Angel');
  });
});

describe('Maelstrom Nexus (CR 702.85a, 601.2i, 613.1f, 604.2)', () => {
  const NAME = NEXUS.golden.name;
  const SPELL = parsed('SYNTHETIC G2 Two Drop', 'Creature — Human', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const OTHER = parsed('SYNTHETIC G2 Other Two Drop', 'Creature — Human', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const ELVES = 'Llanowar Elves';
  const start = (opts: { nexus?: boolean; seats?: 3 | 4 } = {}) => {
    const { nexus = true, seats = 3 } = opts;
    const b = scenario({ seats }).define(NEXUS.card.definition).define(SPELL).define(OTHER);
    for (let seat = 1; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand(SPELL.name, OTHER.name)
      .battlefield(...(nexus ? [NAME] : []), 'Plains', 'Plains', 'Plains', 'Plains')
      .library(ELVES, ...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const cascades = (g: ScenarioGame) =>
    g.state.stack.some((id) => g.state.objects[id]?.stack?.kind === 'ability');

  test('it lowers to a grant of cascade to the first spell its controller casts each turn', () => {
    expect(NEXUS.card.definition.faces[0]?.abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordToSpells',
          what: { controller: 'you', nthSpellThisTurn: 1 },
          keyword: { kind: 'cascade' },
        },
      },
    ]);
  });

  test('the first spell cascades: the trigger goes above it and the cascade finds a cheaper card', () => {
    const g = start();
    g.act(0).cast(SPELL.name, { pay: true });
    expect(cascades(g)).toBe(true);
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', purpose: 'cascade' });
    g.act(0).accept();
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the second spell of the turn does not cascade (CR 601.2i)', () => {
    const g = start({ seats: 4 });
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.act(0).cast(OTHER.name, { pay: true });
    expect(cascades(g)).toBe(false);
  });

  test('without it a spell does not cascade', () => {
    const g = start({ nexus: false });
    g.act(0).cast(SPELL.name, { pay: true });
    expect(cascades(g)).toBe(false);
  });

  test("an opponent's first spell does not cascade (613.1f: the spells its controller casts)", () => {
    const b = scenario({ seats: 3 }).define(NEXUS.card.definition).define(SPELL);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(ELVES, ...FILLER);
    b.seat(0).battlefield(NAME);
    b.seat(1).hand(SPELL.name).battlefield('Plains', 'Plains');
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.act(1).cast(SPELL.name, { pay: true });
    expect(cascades(g)).toBe(false);
  });
});
