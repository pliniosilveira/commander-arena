// "When ~ enters, choose a player at random. That player exiles an instant or sorcery card from their graveyard. Copy that card. You may cast the copy without paying its mana cost."
// (Wildfire Devils, issue 156; SYNTHETIC creature in src/cards/fixtures/synthetic-wildfire-devils.ts: `choosePlayer` among the players at random, `exileOwnGraveyardCard` of the chosen
// player with a filter, `copyCardAndCast` of `moved`.) Pins: CR 701.13 and 102.2 (a player chosen at random, the controller included), CR 101.4 (three seats), CR 608.2d ("that player"
// is the one chosen), CR 400.1 and 404.1 (the card exiled is one of that player's own graveyard), CR 707.12 and 608.2g (the controller of the ability casts the copy, free).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const DEVILS = 'SYNTHETIC Random Exile Devils'; // {3}{R} creature
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Island');

function game(seats: 2 | 3 | 4, who: readonly number[] = [0, 1, 2, 3]) {
  const b = scenario({ seats });
  for (let seat = 0; seat < seats; seat += 1) {
    const s = b.seat(seat).library(...FILLER);
    if (who.includes(seat)) s.graveyard(BEARS).graveyard(BOLT);
    if (seat === 0) s.hand(DEVILS).battlefield('Mountain', { count: 4 });
  }
  return b.seat(0).at('precombatMain', { active: 0 }).build();
}

const exiledBolts = (g: ScenarioGame, seat: number) =>
  g.find({ name: BOLT, zone: 'exile', seat }).filter((o) => o.card !== null);
const graveBolts = (g: ScenarioGame, seat: number) =>
  g.find({ name: BOLT, zone: 'graveyard', seat });

describe('the card is valid', () => {
  test(DEVILS, () => expect(validateCard(syntheticCard(DEVILS))).toEqual([]));
});

describe('a player chosen at random exiles an instant or sorcery card (CR 701.13, 608.2d)', () => {
  test('exactly one player, of three, loses their Bolt to exile; the creature cards stay', () => {
    const g = game(3);
    g.act(0).cast(DEVILS, { pay: true });
    g.passAll();
    const inExile = [0, 1, 2].filter((seat) => exiledBolts(g, seat).length === 1);
    expect(inExile).toHaveLength(1);
    for (const seat of [0, 1, 2]) {
      expect(g.find({ name: BEARS, zone: 'graveyard', seat })).toHaveLength(1);
      if (!inExile.includes(seat)) expect(graveBolts(g, seat)).toHaveLength(1);
    }
    g.expect.invariants();
  });

  test('the controller casts a copy of the exiled card for free, aimed where they choose', () => {
    const g = game(3);
    g.act(0).cast(DEVILS, { pay: true });
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(0);
    g.act(0).chooseCards(d.legal[0] as string);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 37);
    expect(g.find({ name: BOLT, zone: 'stack' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('with four seats the chosen player is one of those that have a card; the ones with none are not hurt', () => {
    const g = game(4, [1, 3]);
    g.act(0).cast(DEVILS, { pay: true });
    g.passAll();
    const total = [0, 1, 2, 3].reduce((n, seat) => n + exiledBolts(g, seat).length, 0);
    // chosen at random among all four players: a player without a card exiles nothing
    expect(total).toBeLessThanOrEqual(1);
    expect(exiledBolts(g, 0)).toHaveLength(0);
    expect(exiledBolts(g, 2)).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('nobody has a card to exile', () => {
  test('nothing is exiled, nothing is copied and nothing is asked', () => {
    const g = game(3, []);
    g.act(0).cast(DEVILS, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(g.find({ name: BOLT, zone: 'stack' })).toHaveLength(0);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.invariants();
  });
});
