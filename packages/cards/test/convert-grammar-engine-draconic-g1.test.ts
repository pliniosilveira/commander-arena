// Draconic Destruction deck (issue 157), group G1: Atarka Monument and Sarkhan, the Dragonspeaker. The REAL cards of the owner's golden corpus (real Oracle text) are imported through the
// grammar only, defined in an engine scenario with 3 or 4 seats and played through applyAction. No ruling of any card was read for these tests.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const MONUMENT = real('Atarka Monument');
const SARKHAN = real('Sarkhan, the Dragonspeaker');
const FILLER = Array.from({ length: 30 }, () => 'Island');

const table = (seats: 3 | 4) => {
  const b = scenario({ seats }).define(MONUMENT).define(SARKHAN);
  for (let s = 0; s < seats; s += 1)
    b.seat(s)
      .life(20)
      .library(...FILLER);
  return b;
};

describe('Atarka Monument: {4}{R}{G}: becomes a 4/4 red and green Dragon artifact creature with flying until end of turn', () => {
  test.each([3, 4] as const)(
    'with %i seats: it is an artifact creature for the turn only',
    (seats) => {
      const g = table(seats)
        .seat(0)
        .battlefield(
          MONUMENT.name,
          'Mountain',
          'Mountain',
          'Mountain',
          'Mountain',
          'Mountain',
          'Forest',
        )
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).activate(MONUMENT.name, { ability: 1, pay: true });
      g.passAll();
      const me = g.view(0).battlefield.find((o) => o.name === MONUMENT.name);
      expect(me?.types).toEqual(['artifact', 'creature']);
      expect(me?.subtypes).toEqual(['Dragon']);
      expect(me?.colors).toEqual(['R', 'G']);
      expect(me?.power).toBe(4);
      expect(me?.toughness).toBe(4);
      expect(me?.keywords).toContain('flying');
      g.expect.invariants();
      g.advanceTo('upkeep', { turn: 'next' });
      const after = g.view(0).battlefield.find((o) => o.name === MONUMENT.name);
      expect(after?.types).toEqual(['artifact']);
      expect(after?.subtypes).toEqual([]);
      expect(after?.keywords).not.toContain('flying');
    },
  );

  test('without {4}{R}{G} it cannot be activated', () => {
    const g = table(3)
      .seat(0)
      .battlefield(MONUMENT.name, 'Mountain', 'Mountain')
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.illegal(0, { activate: MONUMENT.name, ability: 1 });
  });
});

describe('Sarkhan, the Dragonspeaker', () => {
  test.each([3, 4] as const)(
    'with %i seats: +1 makes him a legendary 4/4 red Dragon creature until end of turn',
    (seats) => {
      const g = table(seats)
        .seat(0)
        .battlefield(SARKHAN.name)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).activate(SARKHAN.name, { ability: 0 });
      g.passAll();
      const me = g.view(0).battlefield.find((o) => o.name === SARKHAN.name);
      // Not "that's still a planeswalker": the card types are replaced (CR 205.1a), the loyalty counters stay.
      expect(me?.types).toEqual(['creature']);
      expect(me?.supertypes).toContain('legendary');
      expect(me?.subtypes).toContain('Dragon');
      expect(me?.colors).toEqual(['R']);
      expect(me?.power).toBe(4);
      expect(me?.toughness).toBe(4);
      expect(me?.keywords).toEqual(expect.arrayContaining(['flying', 'indestructible', 'haste']));
      g.expect.counters(SARKHAN.name, { loyalty: 5 });
      g.expect.invariants();
      g.advanceTo('upkeep', { turn: 'next' });
      const after = g.view(0).battlefield.find((o) => o.name === SARKHAN.name);
      expect(after?.types).toEqual(['planeswalker']);
      expect(after?.keywords).not.toContain('flying');
    },
  );

  test('-3 still deals 4 damage to a creature', () => {
    const g = table(3)
      .seat(0)
      .battlefield(SARKHAN.name)
      .seat(1)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SARKHAN.name, { ability: 1, targets: [{ name: 'Serra Angel' }] });
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
  });

  test.each([3, 4] as const)(
    'with %i seats: -6 gives the emblem; the hand is discarded at the end step, and the next draw step draws three cards',
    (seats) => {
      const g = table(seats)
        .seat(0)
        .battlefield(SARKHAN.name, { counters: { loyalty: 6 } })
        .hand('Island', 'Island')
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).activate(SARKHAN.name, { ability: 2 });
      g.passAll();
      g.expect.zone(SARKHAN.name, 'graveyard', { seat: 0 });
      const emblem = getView(g.state, 0).seats[0]?.command.find((o) => o.emblem === true);
      expect(emblem?.oracleText).toContain('draw two additional cards');
      expect(emblem?.oracleText).toContain('discard your hand');
      g.expect.handSize(0, 2);
      g.advanceTo('end');
      g.passAll();
      g.expect.handSize(0, 0);
      // Seat 0's next turn: one card for the turn and two additional ones from the emblem (CR 504.1, 121.1).
      for (let i = 0; i < seats; i += 1) g.advanceTo('draw', { turn: 'next' });
      expect(g.state.turn.activeSeat).toBe(0);
      g.passAll();
      g.expect.handSize(0, 3);
      g.expect.invariants();
    },
  );
});
