// Nightshade Assassin (Merciless Rage Commander 2019 deck, issue 203, group F): "When this creature enters, you may reveal X black cards in your hand. If you do, target creature gets -X/-X
// until end of turn." The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction on three seats. Pins: CR 701.20a
// (revealing shows the cards, they stay in the hand), CR 107.3 and the ruling of 2021-03-19 (X is how many cards the controller chooses to reveal, chosen as the ability resolves, not as it
// goes on the stack), CR 608.2b (a target that became illegal: the ability does not resolve, so nothing is revealed), CR 608.2c ("if you do": at least one card was revealed), CR 702.35a
// (madness: the card is cast from exile for {1}{B} and its enters trigger works as it does cast from the hand).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const ASSASSIN = real('Nightshade Assassin');
const NAME = 'Nightshade Assassin';
const black = (name: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', {
    manaCost: '{B}',
    power: '1',
    toughness: '1',
    colors: ['B'],
  });
const BLACK = [black('Black A'), black('Black B'), black('Black C')];
const RED = parsed('SYNTHETIC Red Bear', 'Creature — Bear', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
  colors: ['R'],
});
const RED_HAND = parsed('SYNTHETIC Red Card', 'Creature — Bear', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
  colors: ['R'],
});
const BIG = parsed('SYNTHETIC Big Bear', 'Creature — Bear', '', {
  manaCost: '{2}{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});
const NIBBLE = parsed('SYNTHETIC Mind Nibble', 'Sorcery', 'Each opponent discards a card.', {
  manaCost: '{B}',
  colors: ['B'],
});
const FILLER = Array.from({ length: 12 }, () => 'Forest');

describe('the real card, whole', () => {
  test('it is valid and reads its trigger as a reveal of any number of black cards, then -X/-X', () => {
    expect(validateCard(ASSASSIN)).toEqual([]);
    expect(ASSASSIN.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'firstStrike' } },
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'handCards',
              player: { kind: 'you' },
              anyNumber: true,
              reveal: true,
              filter: { zone: 'hand', colors: ['B'] },
            },
            {
              kind: 'conditional',
              condition: { kind: 'didPrevious' },
              effect: {
                kind: 'modifyPt',
                power: { kind: 'times', factor: -1, of: { kind: 'movedCount' } },
                toughness: { kind: 'times', factor: -1, of: { kind: 'movedCount' } },
              },
            },
          ],
        },
      },
    ]);
    expect(ASSASSIN.faces[0]?.alternativeCosts?.some((a) => a.kind === 'madness')).toBe(true);
  });
});

describe('the grammar reads only the whole wording', () => {
  const TRIGGER = 'When this creature enters, ';
  const lowered = (text: string) => readAll(text, 'creature').abilities;

  test('any number of cards of another kind, or one card (SYNTHETIC)', () => {
    expect(
      lowered(
        `${TRIGGER}you may reveal any number of creature cards in your hand. If you do, you gain 1 life.`,
      ),
    ).toMatchObject([
      {
        kind: 'triggered',
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'handCards', anyNumber: true, filter: { zone: 'hand', types: ['creature'] } },
            { kind: 'conditional', condition: { kind: 'didPrevious' } },
          ],
        },
      },
    ]);
    expect(
      lowered(`${TRIGGER}you may reveal a red card in your hand. If you do, you gain 1 life.`),
    ).toMatchObject([
      {
        kind: 'triggered',
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'handCards',
              count: 1,
              upTo: true,
              reveal: true,
              filter: { zone: 'hand', colors: ['R'] },
            },
            { kind: 'conditional', condition: { kind: 'didPrevious' } },
          ],
        },
      },
    ]);
  });

  test.each([
    // Not the controller's own hand, not a hand, not a number the rule reads.
    `${TRIGGER}you may reveal X black cards in target player's hand. If you do, target creature gets -X/-X until end of turn.`,
    `${TRIGGER}you may reveal X black cards in your graveyard. If you do, target creature gets -X/-X until end of turn.`,
    `${TRIGGER}you may reveal two black cards in your hand. If you do, target creature gets -2/-2 until end of turn.`,
    `${TRIGGER}you may reveal X black cards in your hand and discard them. If you do, target creature gets -X/-X until end of turn.`,
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').text).toBe(text.replace('this creature', '~'));
  });
});

describe.each([3] as const)('Nightshade Assassin with %i seats', (seats) => {
  /** Seat 0 holds the Assassin, `hand` and four Swamps; seat 1 has the Big Bear, seat 2 a Red Bear. */
  const table = (...hand: readonly string[]): ScenarioGame => {
    let s = scenario({ seats })
      .define(ASSASSIN)
      .define(RED)
      .define(RED_HAND)
      .define(BIG)
      .define(NIBBLE);
    for (const c of BLACK) s = s.define(c);
    const g = s
      .seat(0)
      .hand(NAME, ...hand)
      .battlefield('Swamp', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .battlefield(BIG.name, { label: 'victim' })
      .library(...FILLER)
      .seat(2)
      .battlefield(RED.name, { label: 'redbear' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    return g;
  };
  const reachChoice = (g: ScenarioGame) => {
    g.act(0).chooseTargets('victim');
    g.passAll();
  };

  test('the target is chosen as the trigger goes on the stack; the cards are chosen only as it resolves', () => {
    const g = table(...BLACK.map((c) => c.name));
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets('victim');
    // Nothing is revealed yet: the trigger is on the stack.
    expect(g.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.expect.invariants();
  });

  test('only the black cards of the hand can be named, none to all, and the choice is public', () => {
    const g = table(...BLACK.map((c) => c.name), RED_HAND.name, 'Swamp');
    reachChoice(g);
    const pending = g.state.pending;
    expect(pending?.kind).toBe('chooseCards');
    expect(pending?.seat).toBe(0);
    if (pending?.kind === 'chooseCards') {
      expect(pending.purpose).toBe('handChoice');
      expect(pending.legal).toHaveLength(3);
      expect(pending.legal).not.toContain(g.id(RED_HAND.name));
      expect(pending.min).toBe(0);
      expect(pending.max).toBe(3);
      expect(pending.reveal).toBe(true);
    }
  });

  test('three black cards revealed: X is 3, the target gets -3/-3 and dies; the cards stay in the hand', () => {
    const g = table(...BLACK.map((c) => c.name), RED_HAND.name);
    reachChoice(g);
    g.act(0).chooseCards(...BLACK.map((c) => c.name));
    g.expect.zone(BIG.name, 'graveyard', { seat: 1 });
    for (const c of BLACK) g.expect.zone(c.name, 'hand', { seat: 0 });
    g.expect.zone(RED.name, 'battlefield', { seat: 2 });
    expect(
      g.events.some((e) => e.kind === 'cardsRevealed' && e.from === 'hand' && e.cards.length === 3),
    ).toBe(true);
    g.expect.invariants();
  });

  test('two black cards revealed: X is 2, a 3/3 survives as a 1/1 until end of turn', () => {
    const g = table(...BLACK.map((c) => c.name));
    reachChoice(g);
    g.act(0).chooseCards(BLACK[0]?.name ?? '', BLACK[1]?.name ?? '');
    g.expect.zone(BIG.name, 'battlefield', { seat: 1 });
    g.expect.pt('victim', 1, 1);
    g.advanceTo('end');
    g.expect.pt('victim', 1, 1);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('victim', 3, 3);
  });

  test('revealing none is X = 0 and "if you do" is false: nothing happens and nothing is shown', () => {
    const g = table(...BLACK.map((c) => c.name));
    reachChoice(g);
    g.act(0).chooseCards();
    g.expect.pt('victim', 3, 3);
    expect(g.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
    g.expect.invariants();
  });

  test('with no black card in the hand nothing is asked', () => {
    const g = table(RED_HAND.name, 'Swamp');
    reachChoice(g);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.pt('victim', 3, 3);
  });

  test('another seat may target its own creature too (the target is any creature)', () => {
    const g = table(...BLACK.map((c) => c.name));
    g.act(0).chooseTargets('redbear');
    g.passAll();
    g.act(0).chooseCards(BLACK[0]?.name ?? '');
    g.expect.zone(RED.name, 'graveyard', { seat: 2 });
  });

  test('a target that became illegal: the ability does not resolve and no card is revealed', () => {
    const g = scenario({ seats })
      .define(ASSASSIN)
      .define(BIG)
      .define(BLACK[0] ?? RED)
      .seat(0)
      .hand(NAME, BLACK[0]?.name ?? '')
      .battlefield('Swamp', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain', BIG.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(BIG.name);
    // The controller of the creature kills it in response, with the trigger on the stack.
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [BIG.name], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(g.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
  });

  test("cast for its madness cost it works the same: discarded by an opponent's spell, then cast from exile", () => {
    let s = scenario({ seats }).define(ASSASSIN).define(BIG).define(NIBBLE);
    for (const c of BLACK) s = s.define(c);
    const g = s
      .seat(0)
      .hand(NIBBLE.name)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .hand(NAME, ...BLACK.map((c) => c.name))
      .battlefield('Swamp', { count: 3 })
      .library(...FILLER)
      .seat(2)
      .battlefield(BIG.name, { label: 'victim' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NIBBLE.name, { pay: true });
    g.passAll();
    // Seat 1 has four cards and chooses which to discard: the Assassin.
    g.act(1).chooseCards(NAME);
    g.expect.zone(NAME, 'exile', { seat: 1 });
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 1 });
    g.act(1).chooseTargets('victim');
    g.passAll();
    g.act(1).chooseCards(...BLACK.map((c) => c.name));
    g.expect.zone(BIG.name, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });
});
