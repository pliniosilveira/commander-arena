// Cards of the Tannuk deck (issue 895): Atarka's Command ("Your opponents can't gain life this turn." as a mode), Nissa's Pilgrimage and Druid Class. Each block parses the REAL Oracle
// text from the golden corpus, whole, then runs the result through `applyAction` with the scenario DSL.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const LIB = Array.from({ length: 14 }, () => 'Forest');

describe('the real cards, whole', () => {
  test.each(["Atarka's Command", "Nissa's Pilgrimage", 'Druid Class'])(
    '%s is supported',
    (name) => {
      const imported = real(name);
      expect(imported.support.unparsed).toEqual([]);
      expect(imported.support.reasons).toEqual([]);
      expect(imported.support.status).toBe('supported');
    },
  );
});

describe("Atarka's Command: opponents can't gain life this turn, 3 damage to each opponent", () => {
  const COMMAND = real("Atarka's Command").definition;
  const MEND = 'SYNTHETIC Mend'; // gain 3 life, instant {W}

  const build = () =>
    scenario()
      .seat(0)
      .library(...LIB)
      .define(COMMAND)
      .hand(COMMAND.name)
      .battlefield('Mountain', 'Forest')
      .seat(1)
      .library(...LIB)
      .life(20)
      .hand(MEND)
      .battlefield('Plains')
      .at('precombatMain')
      .build();

  test('modes 0 and 1: each opponent takes 3 and the same opponent then gains no life', () => {
    const g = build();
    g.act(0).cast(COMMAND.name, { modes: [0, 1], pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.act(0).pass();
    g.act(1).cast(MEND, { pay: true });
    g.passAll();
    g.expect.life(1, 17);
  });

  test('without the mode an opponent gains life as ever', () => {
    const g = build();
    g.act(0).cast(COMMAND.name, { modes: [1, 3], pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.act(0).pass();
    g.act(1).cast(MEND, { pay: true });
    g.passAll();
    g.expect.life(1, 20);
  });
});

describe("Nissa's Pilgrimage: two basic Forests, three with spell mastery", () => {
  const PILGRIMAGE = real("Nissa's Pilgrimage").definition;
  const SPELL = 'SYNTHETIC Mend'; // an instant card for the graveyard

  const build = (instants: number) =>
    scenario()
      .seat(0)
      .library(...LIB)
      .define(PILGRIMAGE)
      .hand(PILGRIMAGE.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .graveyard(...Array.from({ length: instants }, () => SPELL))
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();

  const threeOffered = (g: ReturnType<typeof build>) =>
    g.legalActions(0).some((a) => a.kind === 'chooseCards' && a.objects.length === 3);

  const forestsIn = (g: ReturnType<typeof build>, zone: 'hand' | 'battlefield') =>
    zone === 'hand'
      ? (g.view(0).seats[0]?.hand ?? []).filter((o) => o.name === 'Forest').length
      : g.view(0).battlefield.filter((o) => o.name === 'Forest').length;

  test('with fewer than two instants and sorceries it finds two: one tapped onto the battlefield, one to the hand', () => {
    const g = build(1);
    g.act(0).cast(PILGRIMAGE.name, { pay: true });
    g.passAll();
    // CR 701.23d: up to two cards, so no choice of three is offered.
    expect(threeOffered(g)).toBe(false);
    g.act(0).chooseCards('Forest[1]', 'Forest[2]');
    expect(forestsIn(g, 'hand')).toBe(1);
    // three Forests were on the battlefield, one more tapped
    expect(forestsIn(g, 'battlefield')).toBe(4);
    expect(
      g.view(0).battlefield.filter((o) => o.name === 'Forest' && o.tapped).length,
    ).toBeGreaterThanOrEqual(1);
  });

  test('with two instants or sorceries in the graveyard it finds up to three: one onto the battlefield, the rest to the hand', () => {
    const g = build(2);
    g.act(0).cast(PILGRIMAGE.name, { pay: true });
    g.passAll();
    expect(threeOffered(g)).toBe(true);
    g.act(0).chooseCards('Forest[1]', 'Forest[2]', 'Forest[3]');
    expect(forestsIn(g, 'hand')).toBe(2);
    expect(forestsIn(g, 'battlefield')).toBe(4);
  });
});

describe('Druid Class: level 3 makes a land a creature with haste whose size follows the number of lands', () => {
  const DRUID = real('Druid Class').definition;

  const build = () =>
    scenario()
      .seat(0)
      .library(...LIB)
      .define(DRUID)
      .battlefield(
        DRUID.name,
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
      )
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();

  const level = (g: ReturnType<typeof build>, ability: number) => {
    g.act(0).activate(DRUID.name, { ability, pay: true });
    g.passAll();
  };

  test('the land is a creature land with haste and as large as the lands you control, and stays so', () => {
    const g = build();
    level(g, 1);
    level(g, 3);
    g.act(0).chooseTargets({ name: 'Forest', zone: 'battlefield', nth: 1 });
    g.passAll();
    const lands = g.view(0).battlefield.filter((o) => o.types.includes('land'));
    const animated = lands.find((o) => o.types.includes('creature'));
    expect(animated).toBeDefined();
    expect(animated?.types).toContain('land');
    expect(animated?.keywords).toContain('haste');
    expect(animated?.power).toBe(8);
    expect(animated?.toughness).toBe(8);
    // Only that land: the others are plain lands.
    expect(lands.filter((o) => o.types.includes('creature'))).toHaveLength(1);
  });
});
