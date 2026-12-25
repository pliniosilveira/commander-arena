// Balan, Wandering Knight, Raksha Golden Cub, Sunspear Shikari and Leonin Shikari (issue 216, Feline Ferocity). The REAL Oracle texts (the golden corpus's golden.jsonl) go
// through the grammar with no override and are played. Pins: CR 702.6a, 602.5d, 307.5 (equip timing), CR 701.3a, 701.3b (attach), CR 611.3a (as long as); the 2017 rulings of Balan.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BALAN = real('Balan, Wandering Knight');
const RAKSHA = real('Raksha Golden Cub');
const SUNSPEAR = real('Sunspear Shikari');
const LEONIN = real('Leonin Shikari');

const equipment = (name: string): CardDefinition => ({
  ...SUNSPEAR,
  oracleId: `synthetic-${name}`,
  name,
  faces: [
    {
      ...(SUNSPEAR.faces[0] as CardDefinition['faces'][number]),
      name,
      manaCost: ['1'],
      types: ['artifact'],
      subtypes: ['Equipment'],
      colors: [],
      power: null,
      toughness: null,
      oracleText: 'Equip {1}',
      abilities: [
        { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] } },
      ],
    },
  ],
  colorIdentity: [],
});

const SWORD = equipment('SYNTHETIC Feline Sword');
const AXE = equipment('SYNTHETIC Feline Axe');
const PLAINS = ['Plains', 'Plains', 'Plains', 'Plains'];
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'];

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of [BALAN, RAKSHA, SUNSPEAR, LEONIN, SWORD, AXE]) s = s.define(card);
  return s;
};

const keywords = (g: ReturnType<ReturnType<typeof base>['build']>, name: string, list: string[]) =>
  g.expect.derived(name, { keywords: list });

describe('Feline Ferocity equipment cards', () => {
  test('the cards are valid', () => {
    for (const card of [BALAN, RAKSHA, SUNSPEAR, LEONIN]) expect(validateCard(card)).toEqual([]);
  });

  test('Balan has double strike only with two Equipment on it', () => {
    const one = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BALAN.name)
      .battlefield(SWORD.name, { attachedTo: BALAN.name })
      .battlefield(AXE.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    keywords(one, BALAN.name, ['firstStrike']);
  });

  test('its ability, activated after first-strike damage, gives it a second hit (2017 ruling)', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BALAN.name, SWORD.name, AXE.name, ...PLAINS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BALAN.name, target: { player: 2 } }]);
    g.advanceTo('firstStrikeDamage');
    g.act(0).activate(BALAN.name, { pay: true });
    g.passAll();
    g.expect.attached(SWORD.name, BALAN.name);
    g.expect.attached(AXE.name, BALAN.name);
    keywords(g, BALAN.name, ['firstStrike', 'doubleStrike']);
    g.advanceTo('postcombatMain');
    g.expect.life(2, 34);
  });

  test('Raksha gives Cats +2/+2 and double strike only while it is equipped', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(RAKSHA.name, SUNSPEAR.name, SWORD.name, ...PLAINS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(LEONIN.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(SUNSPEAR.name, 2, 2);
    g.act(0).activate(SWORD.name, { targets: [RAKSHA.name], pay: true });
    g.passAll();
    g.expect.pt(RAKSHA.name, 5, 6);
    g.expect.pt(SUNSPEAR.name, 4, 4);
    g.expect.pt(LEONIN.name, 2, 2);
    keywords(g, SUNSPEAR.name, ['doubleStrike']);
  });

  test('Sunspear Shikari has first strike and lifelink only while equipped', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SUNSPEAR.name, SWORD.name, ...PLAINS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    keywords(g, SUNSPEAR.name, []);
    g.act(0).activate(SWORD.name, { targets: [SUNSPEAR.name], pay: true });
    g.passAll();
    keywords(g, SUNSPEAR.name, ['firstStrike', 'lifelink']);
  });

  test('Leonin Shikari lets its controller equip on another turn, and nobody else', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(LEONIN.name, SWORD.name, ...PLAINS)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(AXE.name, SUNSPEAR.name, ...PLAINS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 2, turn: 1 })
      .build();
    g.act(2).pass();
    g.act(0).activate(SWORD.name, { targets: [LEONIN.name], pay: true });
    g.passAll();
    g.expect.attached(SWORD.name, LEONIN.name);
    g.act(2).pass();
    g.act(0).pass();
    expect(getLegalActions(g.state, 1).filter((a) => a.kind === 'activate')).toEqual([]);
  });
});
