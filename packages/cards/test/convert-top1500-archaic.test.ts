// Wandering Archaic // Explore the Vastlands (top 1,500, group 6), the real card of the golden corpus: the copy of an opponent's instant or sorcery unless its caster pays
// (CR 118.12a, 707.10) and the look at the top five by every player (CR 101.4). The other cards are SYNTHETIC. Three seats.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Wandering Archaic // Explore the Vastlands');
if (found === undefined) throw new Error('not in the golden corpus');
const archaic = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const NAME = archaic.definition.name;

const gain = parsed('SYNTHETIC Gain', 'Instant', 'You gain 2 life.', { manaCost: '{0}' });
const spark = parsed('SYNTHETIC Spark', 'Sorcery', 'Draw a card.', { manaCost: '{0}' });

function table() {
  const b = scenario({ seats: 3 });
  for (const def of [archaic.definition, gain, spark]) b.define(def);
  b.seat(0).battlefield(NAME).library('Island', 'Island');
  b.seat(1).hand(gain.name).battlefield('Island', { count: 2 }).library('Island', 'Island');
  b.seat(2).library('Island');
  return b.at('precombatMain', { active: 1 }).build();
}

describe('Wandering Archaic', () => {
  test('is supported and valid', () => {
    expect(archaic.support.unparsed).toEqual([]);
    expect(archaic.support.status).toBe('supported');
    expect(validateCard(archaic.definition)).toEqual([]);
  });

  test('the caster who pays {2} gets no copy', () => {
    const g = table();
    g.act(1).cast(gain.name).pay();
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept().payAuto();
    g.passAll();
    g.expect.life(1, 42);
    g.expect.life(0, 40);
  });

  test('not paying: the controller may copy the spell, and the copy resolves first', () => {
    const g = table();
    g.act(1).cast(gain.name).pay();
    g.passAll();
    g.act(1).decline();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    g.expect.life(0, 42);
    g.expect.life(1, 42);
    g.expect.invariants();
  });

  test('the controller may decline the copy', () => {
    const g = table();
    g.act(1).cast(gain.name).pay();
    g.passAll();
    g.act(1).decline();
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 42);
  });
});

describe('Explore the Vastlands', () => {
  function cast() {
    const b = scenario({ seats: 3 });
    b.define(archaic.definition);
    b.define(gain);
    b.define(spark);
    b.seat(0)
      .hand(NAME)
      .battlefield('Island', { count: 3 })
      .library('Mountain', gain.name, spark.name, 'Island', 'Forest', 'Plains');
    b.seat(1).library('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island');
    b.seat(2).library(spark.name, 'Swamp');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(NAME, { face: 1 }).pay();
    g.passAll();
    return g;
  }

  test('each player in turn order chooses a land and a spell or neither; then everyone gains 3', () => {
    const g = cast();
    let asked: number[] = [];
    for (let i = 0; i < 8 && g.state.pending !== null && g.state.pending.kind !== 'priority'; i++) {
      const seat = g.state.pending.seat;
      asked = [...asked, seat];
      if (seat === 0) {
        g.act(0).chooseCards({
          name: asked.length === 1 ? 'Mountain' : gain.name,
          zone: 'library',
        });
      } else {
        g.act(seat).chooseCards();
      }
      g.passAll();
    }
    // Seat 1 has no spell and seat 2 has both kinds, so each is asked once for each kind they can choose from.
    expect(asked).toEqual([0, 0, 1, 2, 2]);
    g.expect.zone('Mountain', 'hand');
    g.expect.zone(gain.name, 'hand');
    g.expect.librarySize(0, 4);
    g.expect.librarySize(1, 6);
    g.expect.librarySize(2, 2);
    for (const seat of [0, 1, 2] as const) g.expect.life(seat, 43);
    g.expect.invariants();
  });
});
