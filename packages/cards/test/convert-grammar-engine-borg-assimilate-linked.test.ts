// The We Are The Borg deck (issue 80): the assimilate cards that read a link. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine scenario with
// three seats and played through applyAction: Assimilation Assessor ("When this creature enters, exile target opponent's graveyard. Whenever this creature attacks, assimilate a creature card
// exiled with it.") and The Best of Both Worlds (I assimilates a nonartifact creature an opponent controls, II gives artifact creatures +2/+2, III exiles the Borg assimilated with the Saga and
// returns it under its owner's control). The reminder text of the cards is the rule of assimilate; CR 607.2a (linked abilities), 400.7 (a new object), 110.2 (control on entering), 115.1,
// 608.2d (the controller chooses), 305.7 and 714 (the Saga's chapters).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const ASSESSOR = real('Assimilation Assessor');
const BOTH = real('The Best of Both Worlds');
const A = ASSESSOR.golden.name;
const S = BOTH.golden.name;
const BEARS = 'Grizzly Bears'; // Creature - Bear 2/2
const ELVES = 'Llanowar Elves'; // Creature - Elf Druid 1/1
const SPIDER = 'Giant Spider'; // Creature - Spider 2/4
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const golem = parsed('SYNTHETIC Borg Link Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});

describe('the cards read', () => {
  test.each([ASSESSOR, BOTH])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Assimilation Assessor: exile target opponent’s graveyard (linked), then choose a creature card exiled with it and assimilate it', () => {
    const abilities = ASSESSOR.card.definition.faces[0]?.abilities ?? [];
    expect(abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield' },
        effect: { kind: 'exile', linked: true },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'attacks' },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'opponentChoosesCard',
              objects: { kind: 'linkedExile', filter: { types: ['creature'] } },
              byController: true,
              keepChosen: true,
            },
            { kind: 'assimilate', what: { kind: 'moved' } },
          ],
        },
      },
    ]);
  });

  test('The Best of Both Worlds: chapter I assimilates a target, chapter III exiles the Borg of the Saga and returns it under its owner’s control', () => {
    const chapters = (BOTH.card.definition.faces[0]?.abilities ?? []).filter(
      (a) => a.kind === 'chapter' || a.kind === 'triggered',
    );
    const text = JSON.stringify(chapters);
    expect(text).toContain('"kind":"assimilate"');
    expect(text).toContain('"kind":"assimilatedWithThis"');
    expect(text).toContain('"controller":"owner"');
  });
});

describe('Assimilation Assessor: played in a three-seat game', () => {
  const board = (
    opts: { readonly onBattlefield?: boolean; readonly extra?: readonly string[] } = {},
  ) => {
    const b = scenario({ seats: 3 }).define(ASSESSOR.card.definition).seed(4);
    b.seat(0).library(...LIBRARY);
    if (opts.onBattlefield === true) b.seat(0).battlefield(A, 'Swamp');
    else b.seat(0).hand(A).battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
    b.seat(1)
      .library(...LIBRARY)
      .graveyard(BEARS, SPIDER, ...(opts.extra ?? []));
    b.seat(2)
      .library(...LIBRARY)
      .graveyard(ELVES);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const enter = (g: ReturnType<typeof board>, who: 1 | 2) => {
    g.act(0).cast(A, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: who });
    g.passAll();
  };

  test('entering exiles only the graveyard of the opponent chosen', () => {
    const g = board();
    enter(g, 1);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(SPIDER, 'exile', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('the other opponent can be chosen instead', () => {
    const g = board();
    enter(g, 2);
    g.expect.zone(ELVES, 'exile', { seat: 2 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('attacking: I choose one of the creature cards exiled with it and assimilate it; the others stay exiled', () => {
    const g = board();
    enter(g, 1);
    g.advanceTo('declareAttackers', { turn: g.state.turn.number + 3 });
    g.act(0).attack(A, { player: 1 });
    g.passAll();
    g.act(0).chooseCards({ name: SPIDER, zone: 'exile', seat: 1 });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.counters(SPIDER, { '+1/+1': 1 });
    g.expect.pt(SPIDER, 3, 5);
    g.expect.derived(SPIDER, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('a card that is not a creature card is not offered: the choice is among the creature cards exiled with it', () => {
    const g = board({ extra: ['Lightning Bolt'] });
    g.act(0).cast(A, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
    g.advanceTo('declareAttackers', { turn: g.state.turn.number + 3 });
    g.act(0).attack(A, { player: 1 });
    g.passAll();
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 1 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
  });

  test('an Assessor that never exiled anything (it did not enter this way) assimilates nothing (CR 400.7)', () => {
    const g = board({ onBattlefield: true });
    g.advanceTo('declareAttackers');
    g.act(0).attack(A, { player: 1 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });
});

describe('The Best of Both Worlds: played in a three-seat game', () => {
  const board = () => {
    const b = scenario({ seats: 3 }).define(BOTH.card.definition).define(golem).seed(3);
    b.seat(0)
      .library(...LIBRARY)
      .hand(S)
      .battlefield('Plains', 'Plains', 'Plains', 'Island', 'Island', 'Island');
    b.seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, golem.name);
    b.seat(2)
      .library(...LIBRARY)
      .battlefield(ELVES);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const nextTurn = (g: ReturnType<typeof board>) =>
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });

  test('chapter I: a nonartifact creature of an opponent changes sides, with a counter and the Borg types', () => {
    const g = board();
    g.act(0).cast(S, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.derived(ELVES, { types: ['artifact', 'creature'], subtypes: ['Borg'] });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('an artifact creature is not a legal target', () => {
    const g = board();
    g.act(0).cast(S, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseTargets(golem.name)).toThrow();
  });

  test('chapter II: artifact creatures I control get +2/+2 until end of turn, the assimilated one among them', () => {
    const g = board();
    g.act(0).cast(S, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(ELVES);
    g.passAll();
    g.expect.pt(ELVES, 2, 2);
    nextTurn(g);
    g.passAll();
    g.expect.pt(ELVES, 4, 4);
    // The artifact creature of seat 1 is not mine.
    g.expect.pt(golem.name, 3, 3);
  });

  test('chapter III: the Borg is exiled and returns under its owner’s control as a new object: no counter, no Borg types, no link', () => {
    const g = board();
    g.act(0).cast(S, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    nextTurn(g);
    g.passAll();
    nextTurn(g);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.counters(BEARS, {});
    g.expect.pt(BEARS, 2, 2);
    g.expect.derived(BEARS, { types: ['creature'], subtypes: ['Bear'] });
    expect(g.object(BEARS).assimilatedBy).toBeUndefined();
    g.expect.invariants();
  });
});
