// "{5}: Shuffle your library, then exile the top card. Until end of turn, you may play that card without paying its mana cost." (Urza, Lord High Artificer). The REAL Oracle text (the golden
// corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 701.24 (Shuffle) before CR 701.13 (Exile) of the top card of the
// library just shuffled, CR 601.2 and 305.1 (the permission keeps the timing of the card: Urza's rulings), CR 611.2a (it ends with the turn; the card stays exiled).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const URZA = real('Urza, Lord High Artificer');
const DRAKE = parsed('SYNTHETIC UZ Drake', 'Creature — Drake', 'Flying', {
  manaCost: '{3}{U}{U}',
  power: '3',
  toughness: '3',
  colors: ['U'],
});

function game(library: readonly string[]) {
  return scenario({ seats: 2 })
    .define(URZA)
    .define(DRAKE)
    .seat(0)
    .library(...library)
    .battlefield(URZA.name)
    .battlefield('Island', { count: 5 })
    .seat(1)
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}

describe('Urza, Lord High Artificer: shuffle, then exile the top card of that library and play it free this turn', () => {
  test('the card is valid and the ability is a shuffle, an exile of the top card and a free permission until end of turn', () => {
    expect(validateCard(URZA)).toEqual([]);
    const ability = URZA.faces[0]?.abilities.find(
      (a) => a.kind === 'activated' && a.effect.kind === 'sequence',
    );
    expect(ability).toMatchObject({
      cost: [{ kind: 'mana', symbols: ['5'] }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'shuffle', player: { kind: 'you' } },
          { kind: 'exileTop', count: 1 },
          { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'endOfTurn', free: true },
        ],
      },
    });
  });

  test('the library is shuffled first, then its top card is exiled and cast without paying its mana cost', () => {
    const g = game([DRAKE.name, DRAKE.name, DRAKE.name, DRAKE.name]);
    const mark = g.eventsSince(0).length;
    g.act(0).activate(URZA.name, { pay: true });
    g.passAll();
    g.expect.eventLog(
      [
        { kind: 'libraryShuffled', seat: 0 },
        { kind: 'zoneChanged', fromZone: 'library', toZone: 'exile' },
      ],
      { since: mark },
    );
    g.expect.zone(DRAKE.name, 'exile', { seat: 0, count: 1 });
    g.expect.librarySize(0, 3);
    // All five Islands paid for the ability: the Drake ({3}{U}{U}) is cast for free.
    g.act(0).cast({ name: DRAKE.name, zone: 'exile' }, { alternative: 'free' });
    g.passAll();
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('a land exiled this way is played as the land play of the turn (ruling)', () => {
    const g = game(['Forest', 'Forest', 'Forest']);
    g.act(0).activate(URZA.name, { pay: true });
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 0, count: 1 });
    g.expect.legal(0, { playLand: { name: 'Forest', zone: 'exile' } });
    g.act(0).playLand({ name: 'Forest', zone: 'exile' });
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 1 });
  });

  test('a card not played this turn stays exiled and can no longer be played (ruling)', () => {
    const g = game([DRAKE.name, DRAKE.name, DRAKE.name, DRAKE.name]);
    g.act(0).activate(URZA.name, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: { name: DRAKE.name, zone: 'exile' }, alternative: 'free' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.zone(DRAKE.name, 'exile', { seat: 0, count: 1 });
    g.expect.illegal(0, { cast: { name: DRAKE.name, zone: 'exile' }, alternative: 'free' });
  });
});
