/**
 * The web side of Splice onto Arcane (CR 702.47a, 601.2b) as pure models, from real engine states of the scenario DSL and SYNTHETIC cards
 * (engine `synthetic-splice.ts`): the question as the Arcane spell is cast (its words, buttons and what Confirm may send), its place in the undoable cast, the log
 * lines and the words on the spell on the stack. No DOM.
 */
import type { ChooseCardsDecision, GameState, SeatId } from '@commander-arena/engine';
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { answersKicker } from '../src/game/host';
import {
  cardsPrompt,
  confirmLabel,
  discardTitle,
  foundBadge,
  foundDetail,
  foundHint,
  foundReady,
  pickOrderMatters,
  waitingText,
} from '../src/ui/decisions/cards-picker';
import { objectIndex } from '../src/ui/decisions/lookup';
import { buildModel, type Controller } from '../src/ui/decisions/model';
import { initialUi } from '../src/ui/decisions/ui-state';
import { splicedWords } from '../src/ui/format';

const HOST = 'SYNTHETIC Arcane Draw';
const LIFE = 'SYNTHETIC Splice Life'; // {W} gain 1 life, splice {1}
const STUDY = 'SYNTHETIC Splice Study'; // {1}{U} draw, splice {U}
const RITUAL = 'SYNTHETIC Splice Ritual'; // {1}{R} add RRR, splice {1}{R}

function ask(mountains = 3) {
  const g = scenario()
    .seat(0)
    .life(20)
    .hand(HOST, LIFE, STUDY, RITUAL)
    .battlefield('Island', { count: 3 })
    .battlefield('Mountain', { count: mountains })
    .library('Plains', 'Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .build();
  g.act(0).cast(HOST);
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards' || d.purpose !== 'splice') throw new Error('no splice question');
  return { g, d };
}

const hand = (g: ReturnType<typeof ask>['g'], name: string) => g.id({ name, zone: 'hand' });

describe('the splice question', () => {
  test('its words name the spell, the cards and the order', () => {
    const { g, d } = ask();
    const view = getView(g.state, 0);
    const index = objectIndex(view);
    expect(discardTitle(d, index)).toBe(`Splice onto ${HOST}`);
    expect(cardsPrompt(d, index)).toBe(
      `Splice cards from your hand onto ${HOST}, in the order their text happens`,
    );
  });

  test('the buttons: "Don\'t splice" with none, "Splice" with some, and the badge of a pick', () => {
    const { g, d } = ask();
    const life = hand(g, LIFE);
    expect(confirmLabel(d, [])).toBe("Don't splice");
    expect(confirmLabel(d, [life])).toBe('Splice');
    expect(foundBadge(d, [life], life)).toBe('Splice');
  });

  test('Confirm may send none, one payable set in any order, and nothing the engine would refuse', () => {
    const { g, d } = ask(1);
    const life = hand(g, LIFE);
    const study = hand(g, STUDY);
    const ritual = hand(g, RITUAL);
    expect(foundReady([], d)).toBe(true);
    expect(foundReady([life], d)).toBe(true);
    expect(foundReady([study, life], d)).toBe(true);
    expect(foundReady([life, study], d)).toBe(true);
    // The ritual with another card: the costs cannot be paid together.
    expect(foundReady([ritual, study, life], d)).toBe(false);
    expect(foundHint([ritual, study, life], d)).toMatch(/splice costs/);
    expect(foundHint([life], d)).toBeNull();
  });

  test('what the interface says is ready is what the engine lists', () => {
    const { g, d } = ask(3);
    const ids = d.legal;
    const listed = new Set(
      g
        .legalActions(0)
        .flatMap((a) => (a.kind === 'chooseCards' ? [[...a.objects].sort().join(',')] : [])),
    );
    for (let mask = 0; mask < 1 << ids.length; mask += 1) {
      const picks = ids.filter((_, i) => (mask & (1 << i)) !== 0);
      // The engine lists each payable set in every order; the interface accepts the same sets.
      const key = [...picks].sort().join(',');
      expect(foundReady(picks, d), key).toBe(picks.length === 0 || listed.has(key));
    }
  });

  test('the order of the picks matters and is said so', () => {
    const { g, d } = ask();
    expect(pickOrderMatters(d)).toBe(true);
    expect(foundDetail(d, [hand(g, LIFE)])).toMatch(/order you pick/);
  });

  test('the bar offers Confirm with the cards chosen, and a Cancel that rewinds the cast', () => {
    const { g, d } = ask();
    const view = getView(g.state, 0);
    const acts: unknown[] = [];
    const ctl: Controller = { act: (a) => acts.push(a), update: () => {}, openChooser: () => {} };
    const ui = { ...initialUi(d), found: [hand(g, LIFE)] };
    const model = buildModel(view, d, ui, ctl);
    expect((model.bar?.buttons ?? []).map((b) => b.label)).toEqual(['Splice']);
    expect(model.bar?.cancel?.label).toBe('Cancel');
  });

  test('the opponent sees that a splice is being chosen, and no card', () => {
    const { g } = ask();
    const text = waitingText(getView(g.state, 1));
    expect(text).toMatch(/splice/);
    expect(text).not.toMatch(/Splice Life|Splice Study|Splice Ritual/);
  });
});

describe('the answer is a step of the cast that Undo takes back', () => {
  test('answering the splice question keeps the undo point; another chooseCards does not', () => {
    const { g, d } = ask();
    const answer = { kind: 'chooseCards', objects: [hand(g, LIFE)] } as const;
    expect(answersKicker(answer, d)).toBe(true);
    expect(answersKicker({ kind: 'cancel' }, d)).toBe(false);
    const other: ChooseCardsDecision = { ...d, purpose: 'discard' };
    expect(answersKicker(answer, other)).toBe(false);
  });
});

describe('the log and the card on the stack', () => {
  function cast() {
    const { g } = ask();
    const before = g.state;
    g.act(0).chooseCards(LIFE);
    return { g, before };
  }

  test('the log says which cards were spliced, to the caster and to the others', () => {
    const { g, before } = cast();
    const spliced = g.events.find((e) => e.kind === 'spliced');
    if (spliced === undefined) throw new Error('no spliced event');
    const line = (viewer: SeatId) =>
      describeEvent(spliced, before as GameState, g.state, viewer)?.text;
    expect(line(0)).toBe(`You splice ${LIFE} onto the spell.`);
    expect(line(1)).toMatch(new RegExp(`splices ${LIFE} onto the spell\\.$`));
  });

  test('the spell on the stack names the cards spliced onto it', () => {
    const { g } = cast();
    const view = getView(g.state, 1);
    const spell = view.stack.find((o) => o.name === HOST);
    if (spell === undefined) throw new Error('the spell is not on the stack');
    expect(splicedWords(spell)).toBe(`spliced: ${LIFE}`);
  });

  test('a spell with nothing spliced says nothing', () => {
    const { g } = ask();
    g.act(0).chooseCards();
    const spell = getView(g.state, 0).stack.find((o) => o.name === HOST);
    expect(spell === undefined ? 'missing' : splicedWords(spell)).toBeNull();
  });
});
