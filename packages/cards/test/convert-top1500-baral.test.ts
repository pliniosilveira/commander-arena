// Baral, Chief of Compliance (top 1,500, group 6), the real card of the golden corpus: the cost reduction and "whenever a spell or ability you control counters a spell" (CR 701.6a,
// 603.2; a fizzle is not a counter, CR 608.2b). The other cards are SYNTHETIC. Three and four seats.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Baral, Chief of Compliance');
if (found === undefined) throw new Error('not in the golden corpus');
const baral = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const BARAL = baral.definition.name;

const spell = (name: string, text: string, manaCost = '{0}') =>
  parsed(`SYNTHETIC ${name}`, 'Instant', text, { manaCost });
const bolt = spell('Zap', 'You gain 1 life.', '{1}{U}');
const mine = spell('Mine', 'You gain 1 life.', '{1}{U}');
const counter = spell('Veto', 'Counter target spell.', '{1}{U}');
const tax = spell('Tax', 'Counter target spell unless its controller pays {5}.', '{1}{U}');
const kill = spell('Kill', 'Destroy target creature.');
const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{0}',
  power: '2',
  toughness: '2',
});

const filler = (n: number) => Array.from({ length: n }, () => 'Island');

function table() {
  const b = scenario({ seats: 4 });
  for (const def of [baral.definition, bolt, mine, counter, tax, kill, bear]) b.define(def);
  b.seat(0)
    .battlefield(BARAL, bear.name)
    .battlefield('Island', { count: 4 })
    .hand(counter.name, tax.name, mine.name, 'Island')
    .library(...filler(6));
  b.seat(1)
    .battlefield('Island', { count: 4 })
    .hand(bolt.name, counter.name, kill.name)
    .library(...filler(6));
  b.seat(2).library(...filler(6));
  b.seat(3).library(...filler(6));
  return b.at('precombatMain', { active: 1 }).build();
}

/** Seat 1 casts a spell and priority comes to seat 0. */
function opponentCasts(g: ReturnType<typeof table>) {
  g.act(1).cast(bolt.name).pay();
  g.act(1).pass();
  g.act(2).pass();
  g.act(3).pass();
}

const handSize = (g: ReturnType<typeof table>) => g.state.seats[0]?.hand.length ?? 0;

describe('Baral, Chief of Compliance', () => {
  test('is supported and valid', () => {
    expect(baral.support.unparsed).toEqual([]);
    expect(baral.support.status).toBe('supported');
    expect(validateCard(baral.definition)).toEqual([]);
  });

  test.each([counter, tax])('countering with $name: draw, then discard', (with_) => {
    const g = table();
    opponentCasts(g);
    g.act(0)
      .cast(with_.name, { targets: [bolt.name] })
      .pay();
    // {1}{U} costs {U}: one Island is enough.
    expect(
      g.state.battlefield.filter(
        (id) => g.state.objects[id]?.tapped && g.state.objects[id]?.owner === 0,
      ).length,
    ).toBe(1);
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional' && g.state.pending.seat === 1) {
      g.act(1).decline();
      g.passAll();
    }
    g.expect.zone(bolt.name, 'graveyard');
    // The may draw.
    g.expect.pending('confirmOptional', 0);
    const before = handSize(g);
    g.act(0).accept();
    g.passAll();
    g.expect.librarySize(0, 5);
    g.expect.pending('chooseCards', 0);
    expect(handSize(g)).toBe(before + 1);
    g.act(0).chooseCards({ name: 'Island', zone: 'hand', nth: 0 });
    expect(handSize(g)).toBe(before);
    g.expect.invariants();
  });

  test('declining the draw discards nothing', () => {
    const g = table();
    opponentCasts(g);
    g.act(0)
      .cast(counter.name, { targets: [bolt.name] })
      .pay();
    g.passAll();
    const before = handSize(g);
    g.act(0).decline();
    g.passAll();
    expect(handSize(g)).toBe(before);
    g.expect.librarySize(0, 6);
  });

  test("an opponent's counter of your spell does not trigger it", () => {
    const g = table();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    g.act(0).cast(mine.name).pay();
    g.act(0).pass();
    g.act(1)
      .cast(counter.name, { targets: [mine.name] })
      .pay();
    g.passAll();
    g.expect.zone(mine.name, 'graveyard');
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.librarySize(0, 6);
  });

  test('a spell that fizzles is not countered', () => {
    const g = table();
    g.act(1)
      .cast(kill.name, { targets: [bear.name] })
      .pay();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    g.act(0)
      .cast(counter.name, { targets: [kill.name] })
      .pay();
    // The counter itself is countered first by nobody; the kill resolves last. Remove the counter's target and it fizzles.
    g.act(0)
      .cast(tax.name, { targets: [kill.name] })
      .pay();
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional' && g.state.pending.seat === 1) {
      g.act(1).decline();
      g.passAll();
    }
    // One trigger for the one spell really countered; the other counter finds no target and fizzles.
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
  });
});
