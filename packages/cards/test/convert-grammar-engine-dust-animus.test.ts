// Kellan deck (issue 1148): Dust Animus (REAL Oracle text, from the issue's Scryfall import) read through the grammar only and played through applyAction. CR 614.1c and 614.12
// (a replacement effect that modifies how the permanent enters, its condition read as it enters, without it on the battlefield), CR 122.1b (a lifelink counter gives lifelink).
// The lands, the token and the stand-in creature are SYNTHETIC scenario cards.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');

const DUST_ANIMUS = parsed(
  'Dust Animus',
  'Creature — Spirit',
  'Flying\nIf you control five or more untapped lands, this creature enters with two +1/+1 counters and a lifelink counter on it.\nPlot {1}{W} (You may pay {1}{W} and exile this card from your hand. Cast it as a sorcery on a later turn without paying its mana cost. Plot only as a sorcery.)',
  { manaCost: '{1}{W}', power: '2', toughness: '3' },
);

const game = (plains: number, tapped = 0) => {
  const mine = scenario({ seats: 3 })
    .define(DUST_ANIMUS)
    .seat(0)
    .hand(DUST_ANIMUS.name)
    .battlefield('Plains', { count: plains });
  return (tapped > 0 ? mine.battlefield('Forest', { count: tapped, tapped: true }) : mine)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

describe('Dust Animus (CR 614.1c, 614.12, 122.1b)', () => {
  test('the line lowers to two entersWithCounters with the same onlyIf', () => {
    const replacements = DUST_ANIMUS.faces[0]?.abilities.flatMap((a) =>
      a.kind === 'replacement' ? [a.replacement] : [],
    );
    expect(replacements).toEqual([
      expect.objectContaining({ kind: 'entersWithCounters', counter: '+1/+1', count: 2 }),
      expect.objectContaining({ kind: 'entersWithCounters', counter: 'lifelink', count: 1 }),
    ]);
    const [first, second] = replacements ?? [];
    expect(first?.kind === 'entersWithCounters' && first.onlyIf).toBeTruthy();
    expect(second?.kind === 'entersWithCounters' && second.onlyIf).toEqual(
      first?.kind === 'entersWithCounters' ? first.onlyIf : undefined,
    );
  });

  test('with five untapped lands left after paying, it enters with two +1/+1 counters and a lifelink counter', () => {
    const g = game(7);
    g.act(0).cast(DUST_ANIMUS.name).pay();
    g.passAll();
    g.expect.zone(DUST_ANIMUS.name, 'battlefield');
    g.expect.counters(DUST_ANIMUS.name, { '+1/+1': 2, lifelink: 1 });
    g.expect.pt(DUST_ANIMUS.name, 4, 5);
    g.expect.derived(DUST_ANIMUS.name, { keywords: ['flying', 'plot', 'lifelink'] });
    g.expect.invariants();
  });

  test('the lands tapped to cast it do not count: with four untapped lands as it enters, it gets no counters', () => {
    const g = game(6);
    g.act(0).cast(DUST_ANIMUS.name).pay();
    g.passAll();
    g.expect.zone(DUST_ANIMUS.name, 'battlefield');
    g.expect.counters(DUST_ANIMUS.name, {});
    g.expect.pt(DUST_ANIMUS.name, 2, 3);
    g.expect.derived(DUST_ANIMUS.name, { keywords: ['flying', 'plot'] });
    g.expect.invariants();
  });

  test('tapped lands are not untapped lands (CR 110.5)', () => {
    const g = game(6, 3);
    g.act(0).cast(DUST_ANIMUS.name).pay();
    g.passAll();
    g.expect.counters(DUST_ANIMUS.name, {});
    g.expect.invariants();
  });

  test('another condition, another kind of counter or a third kind are not read as this rule', () => {
    const card = (text: string) =>
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Animus',
          typeLine: 'Creature — Spirit',
          oracleText: text,
          manaCost: '{1}{W}',
          power: '2',
          toughness: '3',
        }),
      );
    expect(
      card(
        'If you control a Plains, SYNTHETIC Animus enters with a +1/+1 counter and a flying counter on it.',
      ).support.status,
    ).toBe('supported');
    expect(
      card(
        'If you control a Plains, SYNTHETIC Animus enters with a +1/+1 counter, a flying counter, and a lifelink counter on it.',
      ).support.status,
    ).toBe('unsupported');
  });
});
