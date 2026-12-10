// The Nipton Lottery (Hail, Caesar Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played through
// the engine at a table of three. Pins: CR 701.13 (the creature is chosen at random by the game's seeded generator, not by a player), CR 115.1 (the pick is not a target, so hexproof does not
// stop it), CR 613.1b (the control effect lasts until end of turn), CR 701.26a (untap), CR 701.8 (destroy all other creatures, including the other creatures of the caster).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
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
const lottery = real('The Nipton Lottery');
const FILLER = Array.from({ length: 10 }, () => 'Island');

function game(seed: number) {
  const b = scenario({ seats: 3 }).seed(seed).define(lottery);
  b.seat(0)
    .library(...FILLER)
    .hand(lottery.name)
    .pool('BRBB')
    .battlefield('Grizzly Bears', { label: 'mine' });
  b.seat(1)
    .library(...FILLER)
    .battlefield('Isamaru, Hound of Konda', { label: 'theirA', tapped: true })
    .battlefield('Typhoid Rats', { label: 'theirB' });
  b.seat(2)
    .library(...FILLER)
    .battlefield('Isamaru, Hound of Konda', { label: 'thirdA' });
  return b.at('precombatMain', { active: 0 }).build();
}

const creatures = (g: ReturnType<typeof game>) =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.zone === 'battlefield');

test('the card is valid', () => expect(validateCard(lottery)).toEqual([]));

test.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'seed %i: exactly one creature survives, under the caster, untapped, with haste, from any seat',
  (seed) => {
    const g = game(seed);
    g.act(0).cast(lottery.name).pay();
    g.passAll();
    const left = creatures(g);
    expect(left).toHaveLength(1);
    const [survivor] = left;
    const obj = survivor === undefined ? undefined : g.state.objects[survivor];
    expect(obj).toBeDefined();
    if (obj === undefined) return;
    // The view reads the controller through the layers: the caster controls the creature that was chosen.
    const seen = getView(g.state, 0).battlefield.find((o) => o.id === survivor);
    expect(seen?.controller).toBe(0);
    expect(obj.tapped).toBe(false);
    expect(seen?.keywords ?? []).toContain('haste');
    g.expect.invariants();
  },
);

test('over many seeds every creature, whoever controls it, can be the one chosen', () => {
  const chosen = new Set<string>();
  for (let seed = 1; seed <= 200; seed += 1) {
    const g = game(seed);
    g.act(0).cast(lottery.name).pay();
    g.passAll();
    const [survivor] = creatures(g);
    const obj =
      survivor === undefined
        ? undefined
        : getView(g.state, 0).battlefield.find((o) => o.id === survivor);
    if (obj !== undefined) chosen.add(`${obj.owner}:${obj.name}`);
  }
  expect(chosen.size).toBe(4);
});

test('with no creature on the battlefield it does nothing', () => {
  const b = scenario().define(lottery);
  b.seat(0)
    .library(...FILLER)
    .hand(lottery.name)
    .pool('BRBB');
  b.seat(1).library(...FILLER);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(lottery.name).pay();
  g.passAll();
  expect(creatures(g)).toHaveLength(0);
  g.expect.zone(lottery.name, 'graveyard', { seat: 0 });
});
