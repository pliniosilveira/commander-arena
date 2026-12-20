// "Landfall — Whenever a land you control enters, you may pay {1}{G} if this permanent is attached to a creature you control. If you do, create a token that's a copy of that creature.
// If you didn't create a token this way, create a 1/1 green Insect creature token." (Springheart Nantuko). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar
// as a card with no override and is played through applyAction. Pins: CR 702.103 (bestow), CR 118.3 and 608.2c (the offer and what happens without it), CR 707.2 (the token copies the
// creature), and the rulings: without paying, because you chose not to or because it isn't attached to a creature you control, you still create the Insect.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const NANTUKO = real('Springheart Nantuko');

/** Seat 0 has Nantuko in hand, Forests to pay with and a Forest in hand to play; each seat has Grizzly Bears. */
function board() {
  return scenario({ seats: 2 })
    .define(NANTUKO)
    .seat(0)
    .hand(NANTUKO.name, 'Forest')
    .library('Forest', 'Forest', 'Forest')
    .battlefield('Forest', 'Forest', 'Forest', 'Forest')
    .battlefield('Grizzly Bears', { label: 'mine' })
    .seat(1)
    .library('Forest', 'Forest', 'Forest')
    .battlefield('Grizzly Bears', { label: 'theirs' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}
type Board = ReturnType<typeof board>;

const tokens = (g: Board, name: string) =>
  g.find({ name, zone: 'battlefield' }).filter((o) => o.token !== null);

/** Casts Nantuko bestowed on `host` (or as a creature with no host), then plays the Forest from hand, so landfall triggers. */
function landfall(g: Board, host: string | null) {
  if (host === null) g.act(0).cast(NANTUKO.name, { pay: true });
  else g.act(0).cast(NANTUKO.name, { alternative: 'bestow', targets: [host], pay: true });
  g.passAll();
  g.act(0).playLand({ name: 'Forest', seat: 0, zone: 'hand' });
  g.passAll();
}

describe('Springheart Nantuko', () => {
  test('the card is valid', () => {
    expect(validateCard(NANTUKO)).toEqual([]);
  });

  test('bestowed on your creature: paying creates a token copy of that creature, and no Insect', () => {
    const g = board();
    landfall(g, 'mine');
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept().payAuto();
    g.passAll();
    expect(tokens(g, 'Grizzly Bears')).toHaveLength(1);
    expect(tokens(g, 'Insect')).toHaveLength(0);
    g.expect.invariants();
  });

  test('bestowed on your creature, declining: the Insect', () => {
    const g = board();
    landfall(g, 'mine');
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    expect(tokens(g, 'Grizzly Bears')).toHaveLength(0);
    expect(tokens(g, 'Insect')).toHaveLength(1);
    g.expect.pt('Insect', 1, 1);
  });

  test('as a creature, attached to nothing: no offer, the Insect', () => {
    const g = board();
    landfall(g, null);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(tokens(g, 'Insect')).toHaveLength(1);
  });

  test("bestowed on an opponent's creature: no offer, the Insect", () => {
    const g = board();
    landfall(g, 'theirs');
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(tokens(g, 'Grizzly Bears')).toHaveLength(0);
    expect(tokens(g, 'Insect')).toHaveLength(1);
  });
});
