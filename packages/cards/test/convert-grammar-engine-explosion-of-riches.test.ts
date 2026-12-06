// Issue 156 (Explosion of Riches): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override and is played through applyAction on a four-seat
// table. Pins: CR 101.4 and 608.2d (each other player in turn order chooses whether to draw, the draws come after the last answer: ruling 2020-11-10), CR 121.1 (a player with no card
// in the library draws none, so no ability is made for them), CR 603.12 (the abilities are triggered for each card drawn while the spell resolved, ruling 2020-11-10), CR 115.1 and
// 603.3d (a target opponent chosen at random as the ability goes on the stack, from the seeded generator, among the opponents who can be targeted).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

/** A card of the golden corpus with its text replaced, imported through the grammar. */
function withText(name: string, text: string) {
  const card = GOLDEN.find((c) => c.name === name);
  const [face] = card?.faces ?? [];
  if (card === undefined || face === undefined) throw new Error(`${name} is not in the corpus`);
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text }] }),
    undefined,
    NO_OVERRIDES,
  );
}

const ISLANDS = Array.from({ length: 6 }, () => 'Island');

describe('Explosion of Riches', () => {
  const riches = real('Explosion of Riches');
  const NAME = riches.name;

  /** Four seats; `libraries[i]` is the library of seat i + 1 (an empty list is an empty library). */
  const table = (libraries: readonly (readonly string[])[] = [ISLANDS, ISLANDS, ISLANDS]) => {
    let b = scenario({ seats: 4 })
      .define(riches)
      .seat(0)
      .hand(NAME)
      .battlefield('Mountain', { count: 6 })
      .library(...ISLANDS);
    libraries.forEach((library, i) => {
      b = b.seat(i + 1);
      if (library.length > 0) b = b.library(...library);
    });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const lost = (g: ReturnType<typeof table>, seat: 0 | 1 | 2 | 3) =>
    40 - (g.state.seats[seat]?.life ?? 40);

  test('the card is valid; the target is chosen at random, as the ability goes on the stack', () => {
    expect(validateCard(riches)).toEqual([]);
    expect(JSON.stringify(riches)).toContain('"random":true');
  });

  test('you draw, then each other player in turn order chooses; the draws come after the last answer', () => {
    const g = table();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.pending('confirmOptional', 2);
    g.act(2).decline();
    g.expect.pending('confirmOptional', 3);
    // Nothing is drawn until the last player has answered (CR 101.4).
    g.expect.handSize(1, 0);
    g.act(3).accept();
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 0);
    g.expect.handSize(3, 1);
    g.expect.invariants();
  });

  test('an ability is put on the stack for each card drawn, each with a target opponent picked at random', () => {
    const g = table();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(2).decline();
    g.act(3).accept();
    // Three cards were drawn (yours and two others'): three abilities, none of them with a decision to take.
    expect(g.state.pending?.kind).toBe('priority');
    const abilities = g.state.stack.map((id) => g.state.objects[id]);
    expect(abilities).toHaveLength(3);
    for (const ability of abilities) {
      const [target] = ability?.stack?.chosenTargets ?? [];
      expect(ability?.stack?.chosenTargets).toHaveLength(1);
      expect(target).toMatchObject({ kind: 'player' });
      expect((target as { seat: number }).seat).not.toBe(0);
    }
    g.passAll();
    // 5 damage for each of the three cards, however the random targets fell.
    const total = lost(g, 1) + lost(g, 2) + lost(g, 3);
    expect(total).toBe(15);
    for (const seat of [1, 2, 3] as const) expect(lost(g, seat) % 5).toBe(0);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('the opponent who declined can still be the target: the target is any opponent', () => {
    // Every seat is hit by some run of the seeded generator; over several seeds each opponent is picked at least once.
    const hit = new Set<number>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const turn = 3;
      let b = scenario({ seats: 4 })
        .seed(seed)
        .define(riches)
        .seat(0)
        .hand(NAME)
        .battlefield('Mountain', { count: 6 })
        .library(...ISLANDS)
        .seat(1)
        .library(...ISLANDS)
        .seat(2)
        .library(...ISLANDS)
        .seat(3)
        .library(...ISLANDS);
      b = b.at('precombatMain', { active: 0, turn });
      const g = b.build();
      g.act(0).cast(NAME, { pay: true });
      g.passAll();
      g.act(1).decline();
      g.act(2).decline();
      g.act(3).decline();
      g.passAll();
      for (const seat of [1, 2, 3] as const) if (lost(g, seat) === 5) hit.add(seat);
    }
    expect([...hit].sort()).toEqual([1, 2, 3]);
  });

  test('a player with no card in the library who accepts draws none, so no ability is made for them', () => {
    const g = table([ISLANDS, ISLANDS, []]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(1).decline();
    g.act(2).decline();
    g.act(3).accept();
    g.passAll();
    expect(lost(g, 1) + lost(g, 2) + lost(g, 3)).toBe(5);
  });

  test('the same game twice gives the same targets (all randomness is from the seeded generator)', () => {
    const play = () => {
      const g = table();
      g.act(0).cast(NAME, { pay: true });
      g.passAll();
      g.act(1).accept();
      g.act(2).accept();
      g.act(3).accept();
      g.passAll();
      return [lost(g, 1), lost(g, 2), lost(g, 3)];
    };
    expect(play()).toEqual(play());
  });
});

describe('texts that are not Explosion of Riches are dropped, never half run (SYNTHETIC)', () => {
  test.each([
    // a card drawn is counted only where an instruction before it drew
    'Whenever a card is drawn this way, ~ deals 5 damage to target opponent chosen at random from among your opponents.',
    // a random target is not a controller's choice among players
    'Draw a card, then each other player may draw a card. Whenever a card is drawn this way, ~ deals 5 damage to target player chosen at random.',
    // another amount of cards
    'Draw a card, then each other player may draw two cards. Whenever a card is drawn this way, ~ deals 5 damage to target opponent chosen at random from among your opponents.',
  ])('%s', (text) => {
    const imported = withText('Explosion of Riches', text.replaceAll('~', 'Explosion of Riches'));
    expect(imported.support.status).not.toBe('supported');
  });
});
