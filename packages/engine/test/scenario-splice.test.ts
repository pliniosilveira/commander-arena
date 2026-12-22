// Splice onto Arcane (CR 702.47a to 702.47e, 612.10): "You may reveal this card from your hand as you cast an Arcane spell. If you do, that spell gains the text of this card's rules text
// and you pay [cost] as an additional cost to cast that spell."
// Pins: CR 702.47a (offered as an Arcane spell is cast, after the modes and before the optional costs, CR 601.2b; the splice cost joins the total cost, CR 601.2f; the card is revealed and stays in the hand,
// so it can be discarded to pay the spell's own cost), 702.47b (several cards, revealed together, in the order the caster chooses, after the spell's own effects; no card twice),
// 702.47c and 612.10 (the spell gains only the text), 702.47e (the spell loses it when it leaves the stack), 707.10 (a copy of the spell has the spliced text), 733 (cancel).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-splice.ts, synthetic-costs.ts, synthetic-copies.ts, synthetic-keywords-2.ts) except Counterspell and the basic lands.
import { describe, expect, test } from 'vitest';
import { applyAction, getView, legalActionsForDecision } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const HOST = 'SYNTHETIC Arcane Draw'; // {U} Instant — Arcane: draw a card
const HOST_DISCARD = 'SYNTHETIC Arcane Discard'; // {U} Instant — Arcane, discard a card as an additional cost: draw a card
const KICKER = 'SYNTHETIC Arcane Kicker'; // {U} Instant — Arcane, kicker {1}: draw a card
const PLAIN = 'SYNTHETIC Plain Draw'; // {U} Instant, not Arcane: draw a card
const RITUAL = 'SYNTHETIC Splice Ritual'; // {1}{R} Arcane: add {R}{R}{R}; splice onto Arcane {1}{R}
const LIFE = 'SYNTHETIC Splice Life'; // {W} Arcane: gain 1 life; splice onto Arcane {1}
const STUDY = 'SYNTHETIC Splice Study'; // {1}{U} Arcane: draw a card; splice onto Arcane {U}
const CHANT = 'SYNTHETIC Spell Chant'; // instants and sorceries you cast cost {1} less
const TWIN = 'SYNTHETIC Twin Spell'; // {U}{U}: copy target instant or sorcery spell
const COUNTERSPELL = 'Counterspell';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
type Builder = ReturnType<typeof scenario>;

/** Seat 0's precombat main phase with the cards given, and libraries that do not run out. */
function game(configure: (b: Builder) => Builder): ScenarioGame {
  return configure(scenario().seat(0).life(20))
    .seat(0)
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .build();
}

const lands = (b: Builder, island: number, mountain: number): Builder =>
  b.battlefield('Island', { count: island }).battlefield('Mountain', { count: mountain });

const handNames = (g: ScenarioGame): string[] =>
  (getView(g.state, 0).seats[0]?.hand ?? []).map((c) => c.name ?? '').sort();

const pool = (g: ScenarioGame) => (g.state.seats[0]?.manaPool ?? []).map((m) => m.color).join('');

const resolveTop = (g: ScenarioGame): void => {
  g.pass();
  g.pass();
};

describe('the question (CR 601.2b, 702.47a)', () => {
  test('is asked as an Arcane spell is cast and lists what could be paid', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL), 1, 2));
    g.act(0).cast(HOST);
    const d = chooseCardsDecision(g);
    const ritual = g.id({ name: RITUAL, zone: 'hand' });
    expect(d).toMatchObject({
      seat: 0,
      purpose: 'splice',
      zone: 'hand',
      forCost: true,
      reveal: true,
      min: 0,
      max: 1,
      legal: [ritual],
      payableSets: [[ritual]],
    });
    expect(d.source).toBe(g.id({ name: HOST, zone: 'stack' }));
    expect(g.state.casting?.stage).toBe('splice');
    // Nothing, or the card: both are legal answers, and so is taking the cast back.
    expect(g.legalActions(0)).toEqual([
      { kind: 'chooseCards', objects: [] },
      { kind: 'chooseCards', objects: [ritual] },
      { kind: 'cancel' },
      { kind: 'concede' },
    ]);
  });

  test('is not asked for a spell that is not Arcane', () => {
    const g = game((b) => lands(b.seat(0).hand(PLAIN, RITUAL), 1, 2));
    g.act(0).cast(PLAIN);
    g.expect.pending('payMana', 0);
  });

  test('is not asked when the spell and the splice cost cannot both be paid', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL), 1, 1));
    g.act(0).cast(HOST);
    g.expect.pending('payMana', 0);
  });

  test('is not asked when no card in the hand has splice', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, PLAIN), 1, 2));
    g.act(0).cast(HOST);
    g.expect.pending('payMana', 0);
  });

  test('lists only the sets whose cost can be paid together with the spell', () => {
    // Three mana: the host ({U}) with the ritual ({1}{R}), or with the life card ({1}), never with both.
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL, LIFE), 1, 2));
    g.act(0).cast(HOST);
    const d = chooseCardsDecision(g);
    const ritual = g.id({ name: RITUAL, zone: 'hand' });
    const life = g.id({ name: LIFE, zone: 'hand' });
    expect(d.payableSets).toEqual([[ritual], [life]]);
    expect(d.max).toBe(1);
    // The answer must be one of them: both together are not payable.
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [ritual, life] }).ok).toBe(
      false,
    );
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [life, ritual] }).ok).toBe(
      false,
    );
  });

  test('the decision-only listing and the answer check agree on the payable sets', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL, LIFE, STUDY), 2, 3));
    g.act(0).cast(HOST);
    const d = chooseCardsDecision(g);
    const listed = legalActionsForDecision(d);
    const answers = listed.flatMap((a) => (a.kind === 'chooseCards' ? [a.objects] : []));
    expect(answers.length).toBeGreaterThan(4);
    for (const objects of answers) {
      expect(applyAction(g.state, 0, { kind: 'chooseCards', objects }).ok).toBe(true);
    }
    // Every ordering of a payable pair is listed and accepted; a card twice is not.
    const [a, b] = d.legal;
    if (a === undefined || b === undefined) throw new Error('two cards expected');
    expect(answers).toContainEqual([a, b]);
    expect(answers).toContainEqual([b, a]);
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [a, a] }).ok).toBe(false);
    // The engine's own list is the same as the decision's.
    expect(g.legalActions(0).filter((x) => x.kind === 'chooseCards')).toEqual(
      listed.filter((x) => x.kind === 'chooseCards'),
    );
  });

  test('cancel takes the whole cast back (CR 733)', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL), 1, 2));
    const before = g.positionHash();
    g.act(0).cast(HOST);
    g.choose({ kind: 'cancel' });
    expect(g.positionHash()).toBe(before);
    expect(g.state.casting).toBeNull();
  });

  test('comes before the kicker question, which is asked only when it can be paid with the splice cost (CR 601.2b, 601.2f)', () => {
    // Four lands pay the host ({U}), the kicker ({1}) and the ritual ({1}{R}); three do not pay all of them.
    const four = game((b) => lands(b.seat(0).hand(KICKER, RITUAL), 1, 3));
    const handle = four.act(0).cast(KICKER);
    expect(chooseCardsDecision(four).purpose).toBe('splice');
    handle.splice(RITUAL);
    four.expect.pending('confirmOptional', 0);
    expect(four.state.pending).toMatchObject({ purpose: 'kicker' });

    const three = game((b) => lands(b.seat(0).hand(KICKER, RITUAL), 1, 2));
    three.act(0).cast(KICKER).splice(RITUAL);
    three.expect.pending('payMana', 0);
    // Declining the splice leaves the kicker to be asked as always.
    const declined = game((b) => lands(b.seat(0).hand(KICKER, RITUAL), 1, 2));
    declined.act(0).cast(KICKER).splice();
    expect(declined.state.pending).toMatchObject({ purpose: 'kicker' });
  });
});

describe('the cost (CR 601.2f, 702.47a)', () => {
  test('the splice cost is added to the total cost and the card stays in the hand', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL), 1, 2));
    const handle = g.act(0).cast(HOST).splice(RITUAL);
    // {U} + {1}{R}.
    expect([...(g.state.casting?.totalCost ?? [])].sort()).toEqual(['1', 'R', 'U']);
    expect(handNames(g)).toEqual([RITUAL]);
    const lastCast = g.state.stack.at(-1);
    expect(
      lastCast === undefined ? undefined : g.state.objects[lastCast]?.stack?.spliced,
    ).toHaveLength(1);
    handle.pay();
    expect(g.state.seats[0]?.manaPool).toHaveLength(0);
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.tapped)).toHaveLength(3);
  });

  test('a cost reduction applies to the total with the splice cost, not to the spell alone', () => {
    // {U} + {1}{R} with "instants cost {1} less": two lands pay it.
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL).battlefield(CHANT), 1, 1));
    const handle = g.act(0).cast(HOST).splice(RITUAL);
    expect([...(g.state.casting?.totalCost ?? [])].sort()).toEqual(['R', 'U']);
    handle.pay();
    expect(g.state.stack).toHaveLength(1);
  });

  test('is paid for a spell cast without paying its mana cost too (CR 118.9d)', () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Cascade Giant', RITUAL)
      .battlefield('Mountain', { count: 6 })
      .library(HOST, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast('SYNTHETIC Cascade Giant', { pay: true });
    resolveTop(g);
    g.act(0).accept();
    // The Arcane spell found is cast for free, and the splice onto it still costs {1}{R}.
    expect(chooseCardsDecision(g).purpose).toBe('splice');
    expect(g.state.casting?.object).toBeDefined();
    g.choose({ kind: 'chooseCards', objects: [g.id({ name: RITUAL, zone: 'hand' })] });
    expect(g.state.casting?.totalCost).toEqual(['1', 'R']);
  });
});

describe('the spell with the text spliced on (CR 702.47b, 702.47c, 612.10)', () => {
  test('does its own text first, then what the card says, and the card is not affected', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL), 1, 2));
    g.act(0).cast(HOST).splice(RITUAL).pay();
    expect(getView(g.state, 1).stack.find((o) => o.name === HOST)?.spliced).toEqual([RITUAL]);
    const mark = g.mark();
    resolveTop(g);
    // The host drew its card, then the spliced text added {R}{R}{R}.
    expect(handNames(g)).toEqual(['Plains', RITUAL]);
    expect(pool(g)).toBe('RRR');
    const drawn = g.eventsSince(mark).findIndex((e) => e.kind === 'cardDrawn');
    expect(drawn).toBeGreaterThanOrEqual(0);
    // The host goes to the graveyard as the card it is: it has lost the splice (CR 702.47e).
    const host = g.object({ name: HOST, zone: 'graveyard' });
    expect(host.stack).toBeNull();
  });

  test('two spliced cards happen in the order the caster lists them, after the spell', () => {
    const run = (first: string, second: string): string[] => {
      const g = game((b) => lands(b.seat(0).hand(HOST, LIFE, STUDY), 3, 2));
      g.act(0).cast(HOST).splice(first, second).pay();
      const mark = g.mark();
      resolveTop(g);
      return g
        .eventsSince(mark)
        .flatMap((e) =>
          e.kind === 'lifeChanged' ? ['life'] : e.kind === 'cardDrawn' ? ['draw'] : [],
        );
    };
    expect(run(LIFE, STUDY)).toEqual(['draw', 'life', 'draw']);
    expect(run(STUDY, LIFE)).toEqual(['draw', 'draw', 'life']);
  });

  test('the cost of every card spliced is paid, and the same card cannot be spliced twice (CR 702.47b)', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, LIFE, STUDY), 3, 2));
    g.act(0).cast(HOST);
    const life = g.id({ name: LIFE, zone: 'hand' });
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: [life, life] }).ok).toBe(false);
    g.act(0).chooseCards(LIFE, STUDY);
    // {U} + {1} + {U}.
    expect([...(g.state.casting?.totalCost ?? [])].sort()).toEqual(['1', 'U', 'U']);
  });

  test('the cards are revealed to every player when they are chosen (CR 702.47a, 701.20)', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL), 1, 2));
    const mark = g.mark();
    g.act(0).cast(HOST).splice(RITUAL);
    const events = g.eventsSince(mark);
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'cardsRevealed', seat: 0, names: [RITUAL], from: 'hand' }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'spliced', seat: 0, names: [RITUAL] }),
    );
  });

  test("a spliced card can be discarded to pay the spell's own cost and its text still happens", () => {
    const g = game((b) => lands(b.seat(0).hand(HOST_DISCARD, RITUAL), 1, 2));
    g.act(0).cast(HOST_DISCARD).splice(RITUAL).pay();
    // The only card left in the hand is the one that was spliced: it is the one discarded.
    if (g.state.pending?.kind === 'chooseCards') {
      g.choose({ kind: 'chooseCards', objects: [g.id({ name: RITUAL, zone: 'hand' })] });
    }
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    resolveTop(g);
    expect(pool(g)).toBe('RRR');
    expect(g.object({ name: RITUAL, zone: 'graveyard' })).toBeDefined();
  });

  test('a countered spell does nothing with the text, and the card is still in the hand (CR 608.2b)', () => {
    const g = game((b) =>
      lands(b.seat(0).hand(HOST, RITUAL), 1, 2).seat(1).hand(COUNTERSPELL).battlefield('Island', {
        count: 2,
      }),
    );
    g.act(0).cast(HOST).splice(RITUAL).pay();
    g.pass(0);
    g.act(1).cast(COUNTERSPELL, { targets: [{ name: HOST, zone: 'stack' }], pay: true });
    resolveTop(g);
    expect(g.state.stack).toHaveLength(0);
    expect(pool(g)).toBe('');
    expect(handNames(g)).toEqual([RITUAL]);
    expect(g.object({ name: HOST, zone: 'graveyard' }).stack).toBeNull();
  });

  test('a copy of the spell has the spliced text too (CR 707.10, 702.47c)', () => {
    const g = game((b) => lands(b.seat(0).hand(HOST, RITUAL, TWIN), 5, 2));
    g.act(0).cast(HOST).splice(RITUAL).pay();
    g.act(0).cast(TWIN, { targets: [{ name: HOST, zone: 'stack' }], pay: true });
    resolveTop(g); // Twin Spell
    const copy = g.state.stack
      .map((id) => g.state.objects[id])
      .find((o) => o?.copyOf !== undefined);
    expect(copy?.stack?.spliced).toHaveLength(1);
    resolveTop(g); // the copy
    expect(pool(g)).toBe('RRR');
    resolveTop(g); // the host
    expect(pool(g)).toBe('RRRRRR');
  });
});
