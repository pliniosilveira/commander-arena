// Spelltwine (issue 874): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played through the engine.
// Pins: CR 707.12 (a copy of a card, cast), CR 707.2 (copiable values), CR 608.2g (cast during resolution, no priority; "if able" leaves no choice to cast none), CR 118.9 (without paying
// the mana cost), CR 704.5e (a copy that is not cast ceases to exist), CR 101.4 (the opponent's graveyard is chosen by the target). Rule text unchecked against docs/rules (absent in this session).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
};
const twine = real('Spelltwine');
const FILLER = Array.from({ length: 20 }, () => 'Island');

function game(own: readonly string[], theirs: readonly string[]) {
  const b = scenario()
    .define(twine)
    .seat(0)
    .library(...FILLER)
    .hand(twine.name)
    .pool('UUUUUUUUU');
  for (const card of own) b.graveyard(card);
  const c = b.seat(1).library(...FILLER);
  for (const card of theirs) c.graveyard(card);
  return c.at('precombatMain', { active: 0 }).build();
}

const copies = (g: ReturnType<typeof game>) =>
  Object.values(g.state.objects).filter((o) => o.cardCopy === true);

const TARGETS = [
  { name: 'Divination', zone: 'graveyard', seat: 0 },
  { name: 'Divination', zone: 'graveyard', seat: 1 },
] as const;

test('the card is valid', () => expect(validateCard(twine)).toEqual([]));

test('both cards are exiled, both copies must be cast (one question each, none may be skipped), Spelltwine is exiled', () => {
  const g = game(['Divination'], ['Divination']);
  g.act(0).cast(twine.name, { pay: true, targets: [...TARGETS] });
  g.passAll();
  g.expect.zone('Divination', 'exile', { seat: 0 });
  g.expect.zone('Divination', 'exile', { seat: 1 });
  let casts = 0;
  for (let guard = 0; guard < 6 && g.state.pending?.kind === 'chooseCards'; guard += 1) {
    const d = g.state.pending;
    expect(d).toMatchObject({ seat: 0, purpose: 'cast', zone: 'exile', min: 1, max: 1 });
    // "If able": declining to cast is not a legal answer.
    expect(() => g.act(0).chooseCards()).toThrow();
    g.act(0).chooseCards(d.legal[0] as string);
    g.passAll();
    casts += 1;
  }
  expect(casts).toBe(2);
  // Each Divination copy draws two cards.
  expect(g.state.seats[0]?.hand).toHaveLength(4);
  expect(copies(g)).toHaveLength(0);
  g.expect.zone(twine.name, 'exile', { seat: 0 });
  g.expect.invariants();
});

test('the copies may be cast in either order (ruling 2012-07-01)', () => {
  const g = game(['Divination'], ['Divination']);
  g.act(0).cast(twine.name, { pay: true, targets: [...TARGETS] });
  g.passAll();
  const d = g.state.pending;
  expect(d?.kind).toBe('chooseCards');
  if (d?.kind !== 'chooseCards') return;
  expect(d.legal).toHaveLength(2);
  g.act(0).chooseCards(d.legal[1] as string);
  g.passAll();
  const second = g.state.pending;
  expect(second).toMatchObject({ kind: 'chooseCards', purpose: 'cast', min: 1 });
  g.expect.invariants();
});
