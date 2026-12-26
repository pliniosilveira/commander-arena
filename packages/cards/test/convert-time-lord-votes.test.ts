// Trial of a Time Lord and Truth or Consequences with the REAL Oracle text of the corpus's golden.jsonl, played through applyAction with three seats. Pins CR 701.38a (votes in turn order),
// 714.2 (saga chapters), 607.2a (the cards exiled with the permanent), 401.4 (the owner's library), 610.3 (returned as the permanent leaves).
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

const TRIAL = 'Trial of a Time Lord';
const TRUTH = 'Truth or Consequences';
const CARDS = new Map([TRIAL, TRUTH].map((n) => [n, real(n)]));
const FILLER = Array.from({ length: 20 }, () => 'Plains');

function table(hand: string, lands: readonly string[], theirs: readonly string[] = []) {
  let b = scenario({ seats: 3 });
  for (const c of CARDS.values()) b = b.define(c);
  b = b
    .seat(0)
    .life(20)
    .hand(hand)
    .battlefield(...lands)
    .library(...FILLER);
  for (const seat of [1, 2]) {
    b = b
      .seat(seat)
      .life(20)
      .library(...FILLER);
    if (theirs.length > 0) b = b.battlefield(...theirs);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('every card is valid', () => {
  test.each([TRIAL, TRUTH])('%s', (name) => {
    expect(validateCard(CARDS.get(name) as CardDefinition)).toEqual([]);
  });
});

/** Every player votes in turn order; the decisions of the other kinds are answered by the caller. */
function vote(g: ReturnType<typeof table>, choices: readonly string[]): void {
  choices.forEach((option, seat) => {
    g.act(seat).choose({ kind: 'chooseOption', option });
  });
}

describe('Truth or Consequences (CR 701.38a, secret council)', () => {
  test('a card for each truth vote and 3 damage for each consequences vote to one opponent', () => {
    const g = table(TRUTH, ['Island', 'Island', 'Mountain', 'Mountain']);
    g.act(0).cast(TRUTH);
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
    vote(g, ['truth', 'consequences', 'consequences']);
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    const lives = [1, 2].map((s) => g.state.seats[s]?.life ?? 0).sort();
    expect(lives).toEqual([14, 20]);
    expect(g.state.seats[0]?.life).toBe(20);
  });
});

describe('Trial of a Time Lord (CR 714.2, 607.2a)', () => {
  /** Casts the Saga and drives the game until chapter IV has voted and resolved, targeting a different creature with each of chapters I to III. */
  function play(choices: readonly string[]) {
    const g = table(TRIAL, ['Plains', 'Plains', 'Plains'], ['Grizzly Bears', 'Llanowar Elves']);
    g.act(0).cast(TRIAL);
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    let voted = 0;
    for (let i = 0; i < 400 && voted < 3; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'targets') {
        const bears = [1, 2].flatMap((seat) =>
          Object.values(g.state.objects).filter(
            (o) => o.owner === seat && o.zone === 'battlefield',
          ),
        )[0];
        g.act(0).chooseTargets(bears?.id as never);
      } else if (d?.kind === 'chooseOption') {
        g.act(d.seat).choose({ kind: 'chooseOption', option: choices[voted] as string });
        voted += 1;
      } else if (d?.kind === 'priority') {
        g.act(d.seat).pass();
      } else if (d?.kind === 'declareAttackers') {
        g.act(d.seat).noAttackers();
      } else {
        throw new Error(`asked ${d?.kind}`);
      }
    }
    g.passAll();
    const last = g.state.pending;
    if (last?.kind === 'arrangeCards') {
      g.act(last.seat).choose({ kind: 'arrangeCards', top: [], other: [...last.cards] as never });
      g.passAll();
    }
    return g;
  }

  const theirs = (g: ReturnType<typeof table>, zone: 'exile' | 'library' | 'battlefield') =>
    [1, 2].flatMap((seat) =>
      Object.values(g.state.objects).filter(
        (o) => o.owner === seat && o.zone === zone && o.card !== null,
      ),
    ).length;

  test('guilty: the exiled cards go to the bottom of their owners’ libraries', () => {
    const g = play(['guilty', 'guilty', 'innocent']);
    expect(theirs(g, 'exile')).toBe(0);
    expect(theirs(g, 'battlefield')).toBe(1);
    g.expect.zone(TRIAL, 'graveyard', { seat: 0 });
  });

  test('innocent: the cards come back as the Saga leaves', () => {
    const g = play(['innocent', 'innocent', 'guilty']);
    expect(theirs(g, 'exile')).toBe(0);
    expect(theirs(g, 'battlefield')).toBe(4);
  });
});
