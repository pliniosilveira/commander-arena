// Selective Adaptation (Symbiotic Swarm deck, issue 200), run as written: "Reveal the top seven cards of your library. Choose from among them a card with flying, a card with first strike,
// and so on for double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance. Put one of the chosen cards onto the battlefield, the other chosen
// cards into your hand, and the rest into your graveyard." (CR 701.20a, 701.20b, 608.2d, 401.2, 404.1). The real card is read through the grammar; the cards of the library are SYNTHETIC
// (their names start with "SYNTHETIC"), written with the wording of real cards. Ruling 2020-04-17: a card with more than one of the listed keywords is chosen for the keyword the player picks.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Selective Adaptation');
if (golden === undefined) throw new Error('Selective Adaptation is not in the golden corpus');
const NAME = golden.name;
const TEXT = golden.faces[0]?.oracleText ?? '';

const imported = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const ADAPTATION: CardDefinition = imported.definition;

const creature = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Beast', text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '1',
  });

// One creature card for each keyword the spell looks for.
const WORDS = [
  ['flying', 'Flying'],
  ['first strike', 'First strike'],
  ['double strike', 'Double strike'],
  ['deathtouch', 'Deathtouch'],
  ['haste', 'Haste'],
  ['hexproof', 'Hexproof'],
  ['indestructible', 'Indestructible'],
  ['lifelink', 'Lifelink'],
  ['menace', 'Menace'],
  ['reach', 'Reach'],
  ['trample', 'Trample'],
  ['vigilance', 'Vigilance'],
] as const;
const HAVING = WORDS.map(([word, text]) => ({ word, card: creature(`Having ${word}`, text) }));
const FLYER = creature('Skyfarer', 'Flying');
const SECOND_FLYER = creature('Cloud Drifter', 'Flying');
const STRIKER = creature('Duelist', 'First strike');
const FLYING_STRIKER = creature('Winged Duelist', 'Flying, first strike');
const GUARD = creature('Door Guard', 'Defender');
const BEAR = creature('Plain Bear', '');
const WALKER = creature('Marsh Stalker', 'Swampwalk');
const KNOWN = [
  ...HAVING.map((h) => h.card),
  FLYER,
  SECOND_FLYER,
  STRIKER,
  FLYING_STRIKER,
  GUARD,
  BEAR,
  WALKER,
];
const FILLER = Array.from({ length: 12 }, () => 'Island');

const table = (seats: 2 | 3 | 4, top: readonly CardDefinition[]) => {
  let b = scenario({ seats }).define(ADAPTATION);
  for (const card of KNOWN) b = b.define(card);
  b = b
    .seat(0)
    .hand(NAME)
    .pool('CCCCGG')
    .library(...top.map((c) => c.name), ...FILLER);
  for (let s = 1; s < seats; s++) b = b.seat(s).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};
type Game = ReturnType<typeof table>;

const cast = (g: Game) => {
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
};
const zone = (g: Game, card: CardDefinition) =>
  g.state.objects[g.id({ name: card.name, seat: 0 })]?.zone;

describe('the grammar reads the real card', () => {
  test('Selective Adaptation is fully supported through the grammar only', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    const text = JSON.stringify(ADAPTATION.faces[0]);
    expect(text).toContain('"kind":"lookAtTop"');
    expect(text).toContain('"revealAll":true');
    expect(text).toContain('"keywords":["flying"]');
    expect(text).toContain('"keywords":["vigilance"]');
  });

  test('a list that is short, repeats a keyword, names a family that is no plain keyword, or ends the spell otherwise is not read', () => {
    const variant = (oracleText: string) =>
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Adaptation',
          typeLine: 'Sorcery',
          oracleText,
          manaCost: '{4}{G}{G}',
        }),
      ).support.status;
    const reveal = 'Reveal the top seven cards of your library.';
    const put =
      'Put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard.';
    const choose = (list: string) =>
      `Choose from among them a card with flying, a card with first strike, and so on for ${list}.`;
    expect(variant(`${reveal} ${choose('reach and trample')} ${put}`)).toBe('supported');
    expect(variant(`${reveal} ${choose('flying and trample')} ${put}`)).toBe('unsupported');
    expect(variant(`${reveal} ${choose('landwalk')} ${put}`)).toBe('unsupported');
    expect(variant(`${reveal} ${choose('protection')} ${put}`)).toBe('unsupported');
    expect(variant(`${reveal} ${choose('reach and')} ${put}`)).toBe('unsupported');
    // Another place for the chosen cards or for the rest.
    expect(
      variant(`${reveal} ${choose('reach')} ${put.replace('into your graveyard', 'into exile')}`),
    ).toBe('unsupported');
    expect(
      variant(
        `${reveal} ${choose('reach')} ${put.replace('the other chosen cards into your hand', 'the other chosen cards into your graveyard')}`,
      ),
    ).toBe('unsupported');
    // The text is the card's own.
    expect(TEXT.startsWith('Reveal the top seven cards of your library.')).toBe(true);
  });
});

describe('Selective Adaptation', () => {
  test('a card for every keyword: one goes onto the battlefield (the controller picks), the others into the hand, the rest into the graveyard (CR 608.2d)', () => {
    const g = table(2, [...HAVING.map((h) => h.card), BEAR, GUARD, WALKER].slice(0, 7));
    // Only seven cards are revealed: flying, first strike, double strike, deathtouch, haste, hexproof, indestructible.
    cast(g);
    // Each keyword has one candidate: nothing is asked for them. Which of the seven chosen cards enters is.
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat: 0, min: 1, max: 1 });
    g.act(0).chooseCards(HAVING[3]?.card.name ?? '');
    g.expect.zone(HAVING[3]?.card.name ?? '', 'battlefield', { seat: 0 });
    for (const h of HAVING.slice(0, 7)) {
      if (h.word !== 'deathtouch') g.expect.zone(h.card.name, 'hand', { seat: 0 });
    }
    // Nothing else of the library moved; the card has gone to the graveyard as the spell it is.
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(FILLER.length);
    g.expect.invariants();
  });

  test('the cards not chosen go into the graveyard, the cards below the seventh stay in the library', () => {
    const g = table(2, [
      FLYER,
      SECOND_FLYER,
      BEAR,
      GUARD,
      WALKER,
      HAVING[10]?.card as CardDefinition,
      HAVING[11]?.card as CardDefinition,
      HAVING[1]?.card as CardDefinition,
    ]);
    cast(g);
    // Two flyers: asked. Both flying cards are candidates only for flying.
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat: 0, min: 1, max: 1 });
    g.act(0).chooseCards(SECOND_FLYER.name);
    // Trample, vigilance: one each, automatic. Now one of the three chosen goes to the battlefield.
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat: 0, min: 1, max: 1 });
    g.act(0).chooseCards(HAVING[10]?.card.name ?? '');
    g.expect.zone(SECOND_FLYER.name, 'hand', { seat: 0 });
    g.expect.zone(HAVING[11]?.card.name ?? '', 'hand', { seat: 0 });
    g.expect.zone(HAVING[10]?.card.name ?? '', 'battlefield', { seat: 0 });
    // The flyer not chosen, the bear, the guard and the walker are the rest of the seven.
    for (const card of [FLYER, BEAR, GUARD, WALKER])
      g.expect.zone(card.name, 'graveyard', { seat: 0 });
    // The eighth card was never revealed.
    expect(zone(g, HAVING[1]?.card as CardDefinition)).toBe('library');
    g.expect.invariants();
  });

  test('a card with two of the keywords is chosen for the one the player picks (ruling 2020-04-17)', () => {
    const forFlying = table(2, [FLYING_STRIKER, STRIKER, BEAR]);
    cast(forFlying);
    // Flying: the Winged Duelist only (automatic). First strike: the Duelist only is left (the Winged Duelist is chosen already).
    expect(forFlying.state.pending).toMatchObject({ kind: 'chooseCards', min: 1, max: 1 });
    forFlying.act(0).chooseCards(FLYING_STRIKER.name);
    forFlying.expect.zone(FLYING_STRIKER.name, 'battlefield', { seat: 0 });
    forFlying.expect.zone(STRIKER.name, 'hand', { seat: 0 });
    forFlying.expect.zone(BEAR.name, 'graveyard', { seat: 0 });

    // With a second flyer the player may choose the Winged Duelist for first strike instead (by choosing the other flyer for flying).
    const forStrike = table(2, [FLYING_STRIKER, FLYER, BEAR]);
    cast(forStrike);
    expect(forStrike.state.pending).toMatchObject({ kind: 'chooseCards', min: 1, max: 1 });
    forStrike.act(0).chooseCards(FLYER.name);
    // The Winged Duelist is the only card left with first strike: chosen with no question, then the battlefield.
    expect(forStrike.state.pending).toMatchObject({ kind: 'chooseCards', min: 1, max: 1 });
    forStrike.act(0).chooseCards(FLYING_STRIKER.name);
    forStrike.expect.zone(FLYING_STRIKER.name, 'battlefield', { seat: 0 });
    forStrike.expect.zone(FLYER.name, 'hand', { seat: 0 });
  });

  test('one card chosen: it goes onto the battlefield and nobody is asked', () => {
    const g = table(2, [GUARD, FLYER, BEAR]);
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    g.expect.zone(FLYER.name, 'battlefield', { seat: 0 });
    g.expect.zone(GUARD.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });

  test('no card with any of the keywords: all seven go into the graveyard', () => {
    const g = table(2, [GUARD, BEAR, WALKER, BEAR, GUARD, WALKER, BEAR]);
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    expect(g.state.seats[0]?.library).toHaveLength(FILLER.length);
    expect(
      g.state.seats[0]?.graveyard.filter((id) => g.state.objects[id]?.card !== undefined),
    ).toHaveLength(8);
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('a library of fewer than seven cards is revealed whole', () => {
    let b = scenario({ seats: 2 }).define(ADAPTATION).define(FLYER).define(STRIKER).define(BEAR);
    b = b
      .seat(0)
      .hand(NAME)
      .pool('CCCCGG')
      .library(FLYER.name, STRIKER.name, BEAR.name)
      .seat(1)
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseCards(STRIKER.name);
    g.expect.zone(STRIKER.name, 'battlefield', { seat: 0 });
    g.expect.zone(FLYER.name, 'hand', { seat: 0 });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });

  test('the cards are revealed to every player, and only the library of the caster is read, at any table size (CR 701.20a)', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = table(seats, [FLYER, STRIKER, BEAR]);
      cast(g);
      g.act(0).chooseCards(FLYER.name);
      g.expect.zone(FLYER.name, 'battlefield', { seat: 0 });
      g.expect.zone(STRIKER.name, 'hand', { seat: 0 });
      for (let s = 1; s < seats; s++) {
        expect(g.state.seats[s]?.library).toHaveLength(FILLER.length);
        expect(g.state.seats[s]?.graveyard).toHaveLength(0);
      }
      const revealed = g.eventsSince(0).flatMap((e) => (e.kind === 'cardsRevealed' ? [e] : []));
      expect(revealed).toHaveLength(1);
      expect(revealed[0]).toMatchObject({ seat: 0, from: 'library' });
      expect(revealed[0]?.cards).toHaveLength(3 + FILLER.length > 7 ? 7 : 3);
    }
  });
});
