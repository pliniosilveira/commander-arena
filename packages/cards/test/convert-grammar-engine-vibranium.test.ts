// The Vibranium token (Wakanda Forever deck, group A): the REAL cards of the golden corpus (Dora Milaje Elite, Shuri's Fabricator, T'Challa the Black Panther, The Great Mound, Vibranium
// Mining Mech) read through the grammar only and played through applyAction. Stand-ins are SYNTHETIC and named so. The token is "an artifact with indestructible and '{T}: Add {C}. This mana
// can't be spent to cast a nonartifact spell.'" (the reminder text of the cards, the CR text was not available when this was written); its mana restriction is the engine's
// `noSpellsWithout` (CR 106.6, as the engine cites it), a finality counter is CR 122.6 (as the engine cites it), a Vehicle that becomes a creature is CR 702.122a.
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  getLegalActions,
  getView,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name.replace('’', "'") === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const FILLER = Array.from({ length: 30 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const VIBRANIUM = 'Vibranium';

const onBattlefield = (g: ScenarioGame, seat: number, name: string): number =>
  getView(g.state, 0).battlefield.filter((o) => o.controller === seat && o.name === name).length;

describe('the Vibranium token as the grammar reads it', () => {
  test('"create a tapped Vibranium token" is the Vibranium preset, created tapped', () => {
    const maker = parsed(
      'SYNTHETIC Vibranium Maker',
      'Sorcery',
      'Create a tapped Vibranium token.',
    );
    expect(maker.faces[0]?.spell?.effect).toMatchObject({
      kind: 'createToken',
      token: { kind: 'preset', preset: 'Vibranium' },
      count: 1,
      tapped: true,
    });
  });

  test('"create two tapped Vibranium tokens" counts two', () => {
    const maker = parsed(
      'SYNTHETIC Two Vibranium Maker',
      'Sorcery',
      'Create two tapped Vibranium tokens.',
    );
    expect(maker.faces[0]?.spell?.effect).toMatchObject({
      kind: 'createToken',
      token: { kind: 'preset', preset: 'Vibranium' },
      count: 2,
      tapped: true,
    });
  });

  test('the token is a colorless Vibranium artifact with indestructible', () => {
    const maker = parsed(
      'SYNTHETIC Vibranium Maker',
      'Sorcery',
      'Create a tapped Vibranium token.',
      { manaCost: '{0}' },
    );
    const g = scenario()
      .define(maker)
      .seat(0)
      .hand(maker.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(maker.name, { pay: true });
    g.passAll();
    g.expect.tapped(VIBRANIUM, true);
    g.expect.derived(VIBRANIUM, {
      types: ['artifact'],
      subtypes: ['Vibranium'],
      colors: [],
      keywords: ['indestructible'],
    });
    g.expect.invariants();
  });
});

describe('the mana of a Vibranium token ("This mana can\'t be spent to cast a nonartifact spell")', () => {
  const MAKER = parsed('SYNTHETIC Vibranium Maker', 'Sorcery', 'Create a Vibranium token.', {
    manaCost: '{0}',
  });
  const ARTIFACT = parsed('SYNTHETIC Colorless Gizmo', 'Artifact', '', { manaCost: '{1}' });
  const CREATURE = parsed('SYNTHETIC Colorless Golem', 'Creature — Golem', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });
  const SPELL = parsed('SYNTHETIC Colorless Rite', 'Sorcery', 'You gain 1 life.', {
    manaCost: '{1}',
  });

  const game = () => {
    const g = scenario()
      .define(MAKER)
      .define(ARTIFACT)
      .define(CREATURE)
      .define(SPELL)
      .seat(0)
      .hand(MAKER.name, ARTIFACT.name, CREATURE.name, SPELL.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    return g;
  };

  test('it pays for an artifact spell', () => {
    const g = game();
    g.act(0).cast(ARTIFACT.name).payManual([VIBRANIUM]);
    g.passAll();
    g.expect.zone(ARTIFACT.name, 'battlefield');
  });

  test('it does not pay for a creature spell or a noncreature nonartifact spell', () => {
    for (const name of [CREATURE.name, SPELL.name]) {
      const g = game();
      const result = g.act(0).try.cast(name);
      // The spell is only castable with other mana: the planner finds none, or the manual payment is refused.
      if (result.ok) {
        expect(() => g.act(0).cast(name).payManual([VIBRANIUM])).toThrow();
      }
      g.expect.zone(name, 'hand');
    }
  });

  test('it pays for an activated ability', () => {
    const equip = parsed('SYNTHETIC Gizmo Engine', 'Artifact', '{1}: You gain 1 life.', {
      manaCost: '{0}',
    });
    const h = scenario()
      .define(MAKER)
      .define(equip)
      .seat(0)
      .hand(MAKER.name)
      .battlefield(equip.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    h.act(0).cast(MAKER.name, { pay: true });
    h.passAll();
    const before = h.state.seats[0]?.life;
    h.act(0).activate(equip.name).payManual([VIBRANIUM]);
    h.passAll();
    h.expect.life(0, (before ?? 40) + 1);
  });
});

describe('Dora Milaje Elite ("if an opponent controls more lands than you, create a tapped Vibranium token")', () => {
  const ELITE = real('Dora Milaje Elite');
  const LEGEND = parsed('SYNTHETIC Legendary Bear', 'Legendary Creature — Bear', '', {
    manaCost: '{1}',
    power: '2',
    toughness: '2',
  });

  const enters = (seats: number, mine: number, theirs: readonly number[]) => {
    const b = scenario({ seats })
      .define(ELITE)
      .seat(0)
      .hand(ELITE.name)
      .battlefield('Plains', { count: mine })
      .pool('WW')
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1) {
      b.seat(s).library(...FILLER);
      const lands = theirs[s - 1] ?? 0;
      if (lands > 0) b.battlefield('Island', { count: lands });
    }
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(ELITE.name, { pay: true });
    g.passAll();
    return g;
  };

  test('an opponent with more lands: one tapped Vibranium', () => {
    const g = enters(2, 1, [3]);
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
    g.expect.tapped(VIBRANIUM, true);
  });

  test('equal lands: no token', () => {
    const g = enters(2, 3, [3]);
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(0);
  });

  test('with three opponents, any one of them having more lands is enough', () => {
    const g = enters(4, 2, [1, 1, 5]);
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
  });

  test('with three opponents none of whom has more lands: no token', () => {
    const g = enters(4, 2, [1, 2, 0]);
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(0);
  });

  test('sacrificing it gives your legendary permanents indestructible until end of turn, and only those', () => {
    const g = scenario()
      .define(ELITE)
      .define(LEGEND)
      .seat(0)
      .battlefield(ELITE.name, LEGEND.name, BEARS)
      .library(...FILLER)
      .seat(1)
      .battlefield('Giant Spider')
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(ELITE.name, { pay: true });
    g.passAll();
    g.expect.zone(ELITE.name, 'graveyard');
    g.expect.derived(LEGEND.name, { keywords: ['indestructible'] });
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.derived('Giant Spider', { keywords: ['reach'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(LEGEND.name, { keywords: [] });
  });
});

describe("T'Challa, the Black Panther, Vibranium Mining Mech and The Great Mound", () => {
  const TCHALLA = real("T'Challa, the Black Panther");
  const MECH = real('Vibranium Mining Mech');
  const MOUND = real('The Great Mound');

  test("T'Challa makes a tapped Vibranium token when he enters and another when he attacks", () => {
    const g = scenario()
      .define(TCHALLA)
      .seat(0)
      .hand(TCHALLA.name)
      .battlefield('Plains', { count: 2 })
      .battlefield('Forest')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TCHALLA.name, { pay: true });
    g.passAll();
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
    g.expect.tapped(VIBRANIUM, true);
  });

  test("T'Challa attacking makes a token", () => {
    const g = scenario()
      .define(TCHALLA)
      .seat(0)
      .battlefield(TCHALLA.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: TCHALLA.name }]);
    g.passAll();
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
    g.expect.tapped(VIBRANIUM, true);
  });

  test('the Mech makes a token when it enters', () => {
    const g = scenario()
      .define(MECH)
      .seat(0)
      .hand(MECH.name)
      .battlefield('Plains', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MECH.name, { pay: true });
    g.passAll();
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
    g.expect.tapped(VIBRANIUM, true);
  });

  test('the Mech crewed and attacking makes another token', () => {
    const g = scenario()
      .define(MECH)
      .seat(0)
      .battlefield(MECH.name, BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // Crew 2 is the last ability of the Mech (CR 702.122a: the keyword expands after the printed ones).
    const indexes = getLegalActions(g.state, 0).flatMap((a) =>
      a.kind === 'activate' && a.object === g.id(MECH.name) ? [a.abilityIndex] : [],
    );
    const crewIndex = Math.max(...indexes);
    g.act(0).activate(MECH.name, { ability: crewIndex });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: MECH.name }]);
    g.passAll();
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
  });

  test('The Great Mound: {3}, {T} makes a tapped Vibranium token', () => {
    const g = scenario()
      .define(MOUND)
      .seat(0)
      .battlefield(MOUND.name)
      .battlefield('Plains', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(MOUND.name, { ability: 1, pay: true });
    g.passAll();
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(1);
    g.expect.tapped(VIBRANIUM, true);
    g.expect.tapped(MOUND.name, true);
  });
});

describe("Shuri's Fabricator", () => {
  const FABRICATOR = real("Shuri's Fabricator");
  const GIZMO = 'Sol Ring';

  test('enters with two tapped Vibranium tokens', () => {
    const g = scenario()
      .define(FABRICATOR)
      .seat(0)
      .hand(FABRICATOR.name)
      .battlefield('Plains', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(FABRICATOR.name, { pay: true });
    g.passAll();
    expect(onBattlefield(g, 0, VIBRANIUM)).toBe(2);
    g.expect.tapped('Vibranium[0]', true);
    g.expect.tapped('Vibranium[1]', true);
  });

  const reanimate = () =>
    scenario()
      .define(FABRICATOR)
      .seat(0)
      .battlefield(FABRICATOR.name)
      .battlefield('Plains', { count: 6 })
      .graveyard(GIZMO, BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('returns an artifact card from the graveyard with a finality counter, and only an artifact', () => {
    const g = reanimate();
    g.act(0).activate(FABRICATOR.name, { pay: true, targets: [GIZMO] });
    g.passAll();
    g.expect.zone(GIZMO, 'battlefield');
    g.expect.counters(GIZMO, { finality: 1 });
    g.expect.zone(BEARS, 'graveyard');
    expect(g.act(0).try.activate(FABRICATOR.name).ok).toBe(false);
  });

  test('a creature card is not a legal target', () => {
    const g = reanimate();
    expect(() => g.act(0).activate(FABRICATOR.name, { pay: true, targets: [BEARS] })).toThrow();
  });

  test('only as a sorcery: not on the opponent turn', () => {
    const g = scenario()
      .define(FABRICATOR)
      .seat(0)
      .battlefield(FABRICATOR.name)
      .battlefield('Plains', { count: 6 })
      .graveyard(GIZMO)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    expect(g.act(0).try.activate(FABRICATOR.name).ok).toBe(false);
  });
});
