// Paradigm (Restoration Seminar, Strixhaven-style "Lesson" sorceries): "Then exile this spell. After you first resolve a spell with this name, you may cast a copy of it from exile
// without paying its mana cost at the beginning of each of your first main phases." The keyword `paradigm` is a static ability of an instant or sorcery that works on the stack
// (`rules/paradigm.ts`). The CR text was not in the worktree, so no rule number of Paradigm is cited; the other numbers are those the repository's own comments use: CR 603.7, 603.7d
// (the delayed triggered ability belongs to the controller of the spell), CR 707.12 (a copy of a card), CR 704.5e (a copy that is not cast ceases to exist), CR 707.10 (a copy of a spell
// is no card). Rulings of the card: the delayed ability triggers at the beginning of each of your first main phases for the rest of the game; the copy may be declined, and the ability
// still triggers the next time; what happens to the card in exile after the first resolution does not matter. The card is SYNTHETIC. Played on three seats.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Paradigm Tonic';
const COUNTER = 'Counterspell';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');
const LANDS = ['Island', 'Island', 'Island', 'Island'] as const;

const tonic = (name: string, life: number) =>
  singleFace({
    name,
    manaCost: ['1', 'U'],
    types: ['sorcery'],
    subtypes: ['Lesson'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: `You gain ${life} life. Paradigm`,
    abilities: [{ kind: 'keyword', keyword: { kind: 'paradigm' } }],
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: life } },
  });

function game(...hand: string[]) {
  return scenario({ seats: 3 })
    .define(tonic(SPELL, 2))
    .seat(0)
    .life(20)
    .hand(...hand)
    .battlefield(...LANDS)
    .library(...LIBRARY)
    .seat(1)
    .life(20)
    .hand(COUNTER)
    .battlefield('Island', 'Island')
    .library(...LIBRARY)
    .seat(2)
    .life(20)
    .library(...LIBRARY)
    .seat(0)
    .at('precombatMain')
    .build();
}

type Game = ReturnType<typeof game>;

/** Answers the cast question of the delayed ability: cast the copy (the one card the question offers) or none. */
function castCopy(g: Game, cast: boolean) {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected the cast question, got ${d?.kind}`);
  expect(d.legal).toHaveLength(1);
  g.act(0).choose({ kind: 'chooseCards', objects: cast ? [...d.legal] : [] });
}

/** Walks to the precombat main phase of the next turn of seat 0 and lets its trigger resolve up to the question; the turns of the other seats trigger nothing. */
function toFirstMain(g: Game) {
  do {
    g.advanceTo('precombatMain', { turn: 'next' });
    if (g.state.turn.activeSeat !== 0) expect(g.state.stack).toHaveLength(0);
  } while (g.state.turn.activeSeat !== 0);
  g.passAll();
}

describe('the card is valid', () => {
  test('valid on a sorcery, refused on a creature', () => {
    expect(validateCard(tonic(SPELL, 2))).toEqual([]);
    const creature = {
      ...tonic(SPELL, 2),
      faces: [{ ...tonic(SPELL, 2).faces[0], types: ['creature'] }],
    } as never;
    expect(validateCard(creature).length).toBeGreaterThan(0);
  });
});

describe('the spell resolves', () => {
  test('it does its effect, then the card is exiled and never in the graveyard', () => {
    const g = game(SPELL);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.expect.life(0, 22);
    g.expect.zone(SPELL, 'exile', { seat: 0 });
    g.expect.noObject(SPELL, { zone: 'graveyard' });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.expect.invariants();
  });

  test('a countered spell goes to the graveyard and makes no delayed ability', () => {
    const g = game(SPELL);
    g.act(0).cast(SPELL, { pay: true });
    g.pass(0);
    g.act(1).cast(COUNTER, { targets: [SPELL], pay: true });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.zone(SPELL, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});

describe('the delayed ability', () => {
  test('at the first main phase of its controller: a copy may be cast, which resolves and is not exiled; the card stays in exile', () => {
    const g = game(SPELL);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    toFirstMain(g);
    castCopy(g, true);
    g.passAll();
    g.expect.life(0, 24);
    g.expect.zone(SPELL, 'exile', { seat: 0 });
    // The copy ceased to exist and made no second ability: the one ability waits for the next turn.
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.expect.invariants();
  });

  test('declining the copy casts nothing, and the ability triggers again on the next turn', () => {
    const g = game(SPELL);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    toFirstMain(g);
    castCopy(g, false);
    g.passAll();
    g.expect.life(0, 22);
    expect(g.state.delayedTriggers).toHaveLength(1);
    toFirstMain(g);
    castCopy(g, true);
    g.passAll();
    g.expect.life(0, 24);
  });

  test('a copy is cast every turn, for the rest of the game', () => {
    const g = game(SPELL);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    toFirstMain(g);
    castCopy(g, true);
    g.passAll();
    toFirstMain(g);
    castCopy(g, true);
    g.passAll();
    g.expect.life(0, 26);
    g.expect.zone(SPELL, 'exile', { seat: 0 });
  });

  test('only the first main phase: the postcombat main phase triggers nothing', () => {
    const g = game(SPELL);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    toFirstMain(g);
    castCopy(g, true);
    g.passAll();
    g.advanceTo('postcombatMain');
    g.passAll();
    expect(g.state.pending?.kind === 'chooseCards').toBe(false);
    g.expect.life(0, 24);
  });
});
