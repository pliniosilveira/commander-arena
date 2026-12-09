// "Choose up to four target creature cards in your graveyard that were put there from the battlefield this turn. Return them to the battlefield." read through the grammar and played through
// applyAction (Continue?; CR 115.1, 601.2c, 608.2c, 700.4, 110.2a, 400.7). SYNTHETIC card only: the wording is that of the real card.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('"Choose up to four target creature cards in your graveyard that were put there from the battlefield this turn. Return them to the battlefield."', () => {
  const again = parsed(
    'SYNTHETIC Parsed Again',
    'Instant',
    'Choose up to four target creature cards in your graveyard that were put there from the battlefield this turn. Return them to the battlefield.',
    { manaCost: '{3}{W}', colors: ['W'] },
  );

  const board = () =>
    scenario({ seats: 3 })
      .define(again)
      .seat(0)
      .library(...LIBRARY)
      .hand(again.name, 'Lightning Bolt')
      .battlefield('Mountain', 'Mountain', 'Plains', 'Plains', 'Plains', BEARS, ELVES)
      .graveyard(SPIDER)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the targets are up to four creature cards of your graveyard that died this turn (the Spider, put there another way, is not one)', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt').targets([BEARS]).pay();
    g.passAll();
    g.act(0).cast(again.name);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const spec = d.specs[0];
    expect(spec?.min).toBe(0);
    expect(spec?.max).toBe(4);
    const names = (spec?.legal ?? []).map((t) => {
      if (t.kind !== 'object') return '?';
      const card = g.state.objects[t.id]?.card;
      const inst = card === null || card === undefined ? undefined : g.state.cards[card];
      return inst === undefined ? '?' : g.state.definitions[inst.definition]?.name;
    });
    expect(names).toEqual([BEARS]);
  });

  test('the chosen cards return to the battlefield under your control', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt').targets([BEARS]).pay();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    g.act(0)
      .cast(again.name)
      .targets([{ name: BEARS, zone: 'graveyard' }])
      .pay();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard');
    g.expect.invariants();
  });

  test('with no target chosen nothing happens', () => {
    const g = board();
    g.act(0).cast(again.name).targets([]).pay();
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard');
    g.expect.invariants();
  });

  test('"them" is read only after the instruction that chose the cards: after an exile it is not', () => {
    const after = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Not Again',
        typeLine: 'Instant',
        oracleText:
          'Exile two target creature cards from your graveyard. Return them to the battlefield.',
        manaCost: '{3}{W}',
      }),
    );
    expect(after.support.status).not.toBe('supported');
  });
});
