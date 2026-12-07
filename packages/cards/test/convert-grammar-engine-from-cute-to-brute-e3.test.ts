// From Cute to Brute deck, group E3. The cards are SYNTHETIC: their names are made up and the abilities carry the Oracle wording of the real cards (read from the golden corpus). Each goes
// through the grammar with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 400.7 and 110.2 (entered under your control this turn), CR 122.1
// (counters), CR 120.3 (damage), CR 603.10a (leaves-the-battlefield look back).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

function golden(
  name: string,
  typeLine: string,
  oracleText: string,
  stats: { power: string; toughness: string } | null,
  manaCost = '{1}',
): GoldenCard {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [],
    edhrecRank: null,
    faces: [
      {
        name,
        manaCost,
        typeLine,
        oracleText,
        power: stats?.power ?? null,
        toughness: stats?.toughness ?? null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
}

function imported(card: GoldenCard): CardDefinition {
  const result = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(result.support.unparsed, card.name).toEqual([]);
  expect(result.support.status, card.name).toBe('supported');
  return result.definition;
}

const STATS = { power: '1', toughness: '1' };
const body = (name: string, power = '1', toughness = '1') =>
  imported(golden(name, 'Creature — Bear', '', { power, toughness }, '{1}'));

describe('put a +1/+1 counter on each creature that entered the battlefield under your control this turn', () => {
  const COACH = 'SYNTHETIC Entry Coach';
  const OLD = 'SYNTHETIC Veteran';
  const NEW = 'SYNTHETIC Newcomer';
  const THEIRS = 'SYNTHETIC Rival Newcomer';
  const coach = imported(
    golden(
      COACH,
      'Legendary Creature — Bird Cleric',
      '{T}: Put a +1/+1 counter on each creature that entered the battlefield under your control this turn.',
      STATS,
    ),
  );

  test('the nodes are valid', () => {
    expect(validateCard(coach)).toEqual([]);
    expect(JSON.stringify(coach.faces[0]?.abilities)).toContain('"enteredUnderYourControl":true');
  });

  test('played: only the creatures that came in under your control this turn get a counter', () => {
    const g = scenario()
      .define(coach)
      .define(body(OLD))
      .define(body(NEW))
      .define(body(THEIRS))
      .seat(0)
      .hand(NEW)
      .battlefield('Forest', COACH, OLD)
      .seat(1)
      .hand(THEIRS)
      .battlefield('Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NEW, { pay: true });
    g.passAll();
    g.act(0).activate(COACH);
    g.passAll();
    g.expect.counters(NEW, { '+1/+1': 1 });
    g.expect.counters(OLD, {});
    g.expect.counters(COACH, {});
    g.expect.invariants();
  });
});
