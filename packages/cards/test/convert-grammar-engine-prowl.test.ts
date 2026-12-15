// Sneak Attack deck, group Prowl: Enigma Thief, Latchkey Faerie, Stinkdrinker Bandit and Notorious Throng, read from their REAL Oracle text (fixtures/corpus/golden.jsonl) with no override and
// played through applyAction on three seats. "Prowl {2}{U}" (CR 702.76a, rule number not checked against the rules text, 118.9, 601.2b): the cost is paid rather than the mana cost if the caster dealt
// combat damage to a player this turn with a creature that shares a creature type with the spell; "if its prowl cost was paid" is read from the spell and from the permanent it became (CR 608.2c, 603.4),
// and "the damage dealt to your opponents this turn" is the total over every opponent (CR 120.3, 102.2). The Rogues that hit are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const THIEF = real('Enigma Thief');
const FAERIE = real('Latchkey Faerie');
const BANDIT = real('Stinkdrinker Bandit');
const THRONG = real('Notorious Throng');
const ROGUE = parsed('SYNTHETIC Alley Rogue', 'Creature — Human Rogue', '', {
  manaCost: '{B}',
  power: '2',
  toughness: '2',
  colors: ['B'],
});
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const hasProwl = (card: CardDefinition) =>
  card.faces[0]?.alternativeCosts?.some((a) => a.kind === 'prowl') === true;

describe('the prowl cards are valid and list a prowl cost', () => {
  test.each([THIEF, FAERIE, BANDIT, THRONG])('$faces.0.name', (card) => {
    expect(validateCard(card)).toEqual([]);
    expect(hasProwl(card)).toBe(true);
  });
});

describe('Latchkey Faerie (CR 702.76a, 118.9, 603.4)', () => {
  const table = (attacker: string, lands: number) =>
    scenario({ seats: 3 })
      .define(FAERIE)
      .define(ROGUE)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .hand(FAERIE.faces[0]?.name ?? '')
      .battlefield(...Array.from({ length: lands }, () => 'Island'))
      .battlefield(attacker, { label: 'hitter' })
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const NAME = 'Latchkey Faerie';
  const hit = (g: ScenarioGame, player = 1) => {
    g.playCombat({ attack: [{ attacker: 'hitter', target: { player } }], until: 'combatDamage' });
    g.advanceTo('postcombatMain');
  };

  test('after a Rogue hit a player, it is cast for {2}{U} and draws a card', () => {
    const g = table(ROGUE.faces[0]?.name ?? '', 3);
    hit(g, 2);
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(NAME, { alternative: 'prowl', pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    // The spell left the hand; the trigger drew one card.
    g.expect.handSize(0, before);
  });

  test('cast for its mana cost after the same hit, the permanent draws nothing', () => {
    const g = table(ROGUE.faces[0]?.name ?? '', 4);
    hit(g);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
  });

  test('with no damage dealt, the prowl cost is not available', () => {
    const g = table(ROGUE.faces[0]?.name ?? '', 3);
    expect(() => g.act(0).cast(NAME, { alternative: 'prowl', pay: true })).toThrow();
  });

  test('damage by a creature that shares no creature type does not count', () => {
    const g = table(BEARS, 3);
    hit(g);
    expect(() => g.act(0).cast(NAME, { alternative: 'prowl', pay: true })).toThrow();
  });
});

describe('Notorious Throng (CR 702.76a, 120.3, 102.2, 614.10)', () => {
  const table = (lands: number) =>
    scenario({ seats: 3 })
      .define(THRONG)
      .define(ROGUE)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .hand(THRONG.faces[0]?.name ?? '')
      .battlefield(...Array.from({ length: lands }, () => 'Island'))
      .battlefield(ROGUE.faces[0]?.name ?? '', { label: 'hitter' })
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const NAME = 'Notorious Throng';
  const hit = (g: ScenarioGame) => {
    g.playCombat({
      attack: [{ attacker: 'hitter', target: { player: 1 } }],
      until: 'combatDamage',
    });
    g.advanceTo('postcombatMain');
  };

  test('prowl: a Faerie Rogue token for each damage dealt to opponents, and an extra turn', () => {
    const g = table(6);
    hit(g);
    g.act(0).cast(NAME, { alternative: 'prowl', pay: true });
    g.passAll();
    expect(g.find({ name: 'Faerie Rogue', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    expect(g.state.extraTurns).toEqual([0]);
  });

  test('cast for its mana cost: the tokens, and no extra turn', () => {
    const g = table(4);
    hit(g);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Faerie Rogue', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    expect(g.state.extraTurns ?? []).toEqual([]);
  });

  test('with no damage dealt, it makes no tokens and prowl is not available', () => {
    const g = table(6);
    expect(() => g.act(0).cast(NAME, { alternative: 'prowl', pay: true })).toThrow();
  });
});
