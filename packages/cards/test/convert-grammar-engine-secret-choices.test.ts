// Mob Verdict and Prisoner's Dilemma: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction with three and four seats. Pins: CR 701.38a (each player votes, in turn order from the controller, secretly: nothing shown before every player has voted), 701.38b (a vote for
// another player: never for oneself), 701.38c (a secret choice is revealed together but is not a vote), 101.4 (simultaneous choices in turn order), 120.3 (damage), 121.1 (draw), 608.2c.
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  createRng,
  determinize,
  type GameEvent,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const VERDICT = real('Mob Verdict');
const DILEMMA = real("Prisoner's Dilemma");
const ELF = 'SYNTHETIC Council Elf'; // {G} Elf 1/1, a body to hurt
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('both cards are valid', () => {
  test.each([VERDICT, DILEMMA].map((c) => [c.name, c] as const))('%s', (_name, card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

function table(
  seats: 3 | 4,
  card: CardDefinition,
  boards: Readonly<Record<number, readonly string[]>> = {},
) {
  let b = scenario({ seats }).define(card);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? [card.name] : []))
      .battlefield(
        ...(boards[seat] ?? []),
        ...(seat === 0 ? ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain'] : []),
      )
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

type Game = ReturnType<typeof table>;

/** Every seat in turn order answers the question it is asked with `answers[seat]`; the question must be a secret one that shows nothing of the earlier answers. */
function answerAll(g: Game, seats: number, answers: readonly string[]): void {
  for (let seat = 0; seat < seats; seat += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'vote') throw new Error('not a vote');
    expect(d.seat).toBe(seat);
    // CR 701.38a ("secretly"): a later voter is told nothing of the earlier answers.
    expect(d.vote?.cast).toEqual([]);
    expect(d.vote?.secret).toBe(true);
    const answer = answers[seat];
    if (answer === undefined) throw new Error('no answer');
    g.act(seat).chooseOption(answer);
  }
}

describe('Mob Verdict: "each player secretly votes for another player"', () => {
  test('three seats: a player cannot vote for themselves; damage and cards follow the votes received', () => {
    const g = table(3, VERDICT, { 1: [ELF], 2: [ELF] });
    g.act(0).cast(VERDICT.name, { pay: true });
    g.passAll();
    g.passAll();
    const mark = g.mark();
    // Seat 0 may vote for 1 or 2, never for 0.
    const first = g.state.pending;
    if (first?.kind !== 'chooseOption') throw new Error('not asked');
    expect(first.options).toEqual(['seat:1', 'seat:2']);
    // 0 votes for 1; 1 votes for 0; 2 votes for 0: seat 1 got one vote, seat 0 two.
    answerAll(g, 3, ['seat:1', 'seat:0', 'seat:0']);
    const events = g.eventsSince(mark);
    expect(events.filter((e) => e.kind === 'optionChosen')).toEqual([]);
    expect(
      events.filter(
        (e): e is Extract<GameEvent, { kind: 'votesRevealed' }> => e.kind === 'votesRevealed',
      ),
    ).toHaveLength(1);
    g.expect.life(1, 18);
    g.expect.life(2, 20);
    g.expect.life(0, 20);
    g.expect.zone(ELF, 'graveyard', { seat: 1 });
    g.expect.zone(ELF, 'battlefield', { seat: 2 });
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('four seats: each vote an opponent received is 2 more damage to them and their creatures', () => {
    const g = table(4, VERDICT, { 2: [ELF], 3: [ELF] });
    g.act(0).cast(VERDICT.name, { pay: true });
    g.passAll();
    g.passAll();
    // 0 votes for 2, 1 votes for 2, 2 votes for 3, 3 votes for 2.
    answerAll(g, 4, ['seat:2', 'seat:2', 'seat:3', 'seat:2']);
    g.expect.life(2, 14);
    g.expect.life(3, 18);
    g.expect.life(1, 20);
    g.expect.zone(ELF, 'graveyard', { seat: 2 });
    g.expect.zone(ELF, 'graveyard', { seat: 3 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('a vote for you draws and does not hurt you', () => {
    const g = table(3, VERDICT);
    g.act(0).cast(VERDICT.name, { pay: true });
    g.passAll();
    g.passAll();
    answerAll(g, 3, ['seat:1', 'seat:0', 'seat:0']);
    g.expect.life(0, 20);
    g.expect.handSize(0, 2);
  });
});

describe('Prisoner’s Dilemma: "each opponent secretly chooses silence or snitch"', () => {
  function ask(g: Game, seat: number): void {
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'vote') throw new Error('not a choice');
    expect(d.seat).toBe(seat);
    expect(d.options).toEqual(['silence', 'snitch']);
    expect(d.vote?.cast).toEqual([]);
    expect(d.vote?.secret).toBe(true);
    expect(d.vote?.choice).toBe(true);
  }

  function play(g: Game, answers: readonly string[]) {
    g.act(0).cast(DILEMMA.name, { pay: true });
    g.passAll();
    g.passAll();
    const mark = g.mark();
    answers.forEach((answer, i) => {
      ask(g, i + 1);
      g.act(i + 1).chooseOption(answer);
    });
    return g.eventsSince(mark);
  }

  test('three seats: both silent, 4 damage to each', () => {
    const g = table(3, DILEMMA);
    const events = play(g, ['silence', 'silence']);
    g.expect.life(1, 16);
    g.expect.life(2, 16);
    g.expect.life(0, 20);
    // The choices are not logged one by one and then revealed together once, as a choice (CR 701.38c).
    expect(events.filter((e) => e.kind === 'optionChosen')).toEqual([]);
    const revealed = events.filter(
      (e): e is Extract<GameEvent, { kind: 'votesRevealed' }> => e.kind === 'votesRevealed',
    );
    expect(revealed).toHaveLength(1);
    expect(revealed[0]?.choice).toBe(true);
    g.expect.invariants();
  });

  test('three seats: both snitch, 8 damage to each', () => {
    const g = table(3, DILEMMA);
    play(g, ['snitch', 'snitch']);
    g.expect.life(1, 12);
    g.expect.life(2, 12);
  });

  test('three seats: mixed, 12 damage to the one who stayed silent only', () => {
    const g = table(3, DILEMMA);
    play(g, ['silence', 'snitch']);
    g.expect.life(1, 8);
    g.expect.life(2, 20);
  });

  test('four seats: one snitch among three is mixed; three silent is 4 each; three snitch is 8 each', () => {
    const mixed = table(4, DILEMMA);
    play(mixed, ['silence', 'snitch', 'silence']);
    mixed.expect.life(1, 8);
    mixed.expect.life(2, 20);
    mixed.expect.life(3, 8);
    const silent = table(4, DILEMMA);
    play(silent, ['silence', 'silence', 'silence']);
    silent.expect.life(1, 16);
    silent.expect.life(2, 16);
    silent.expect.life(3, 16);
    const snitch = table(4, DILEMMA);
    play(snitch, ['snitch', 'snitch', 'snitch']);
    snitch.expect.life(1, 12);
    snitch.expect.life(3, 12);
  });

  test('the opponents choose in turn order, and the log of the reveal says what each chose', () => {
    const g = table(3, DILEMMA);
    const events = play(g, ['snitch', 'silence']);
    const revealed = events.find((e) => e.kind === 'votesRevealed');
    expect(revealed).toMatchObject({
      cast: [
        { seat: 1, option: 'snitch' },
        { seat: 2, option: 'silence' },
      ],
    });
  });

  test('the sample an AI plays out from does not hold the choices the other seats made (CR 701.38a)', () => {
    const g = table(4, DILEMMA);
    g.act(0).cast(DILEMMA.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(1).chooseOption('snitch');
    const sample = determinize(g.state, 2, createRng(7));
    const head = sample.resolution?.queue[0];
    expect(head?.kind).toBe('vote');
    if (head?.kind !== 'vote') return;
    expect(head.cast.map((c) => c.option)).toEqual(['silence']);
  });

  test('flashback: the card has the flashback ability', () => {
    expect(JSON.stringify(DILEMMA)).toContain('flashback');
  });
});
