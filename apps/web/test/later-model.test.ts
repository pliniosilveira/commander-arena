/**
 * The words of the cast-later family (D-128) as pure functions: the buttons, the payment prompts, the
 * questions, the engine's abilities on the stack, the badges, the marks of a card in exile, and what the
 * log says of a foretell. Fake views, no DOM.
 */
import type {
  ConfirmOptionalDecision,
  ObjectView,
  PriorityDecision,
  StackAbility,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { alternativeBadge } from '../src/game/alt-cost';
import {
  castNowButtons,
  castNowPrompt,
  delayedWording,
  dropYou,
  exileMarks,
  laterAbilityWords,
  laterFacts,
  laterOrderWording,
  miracleRevealPrompt,
  specialActionLabel,
  specialPayPrompt,
} from '../src/game/later-text';
import { menuItems } from '../src/ui/decisions/abilities';
import { foretellCastLabel } from '../src/ui/decisions/alt-cost';
import { exileBadge } from '../src/ui/decisions/layouts';
import { optionalAsk } from '../src/ui/decisions/optional';
import { clickOutcome, playableObjects } from '../src/ui/decisions/priority';
import { lookupIndexFor } from './decisions-helpers';

const card = (name: string, patch: Partial<ObjectView> = {}): ObjectView =>
  ({
    id: 'o1',
    name,
    controller: 0,
    owner: 0,
    zone: 'hand',
    types: ['creature'],
    manaCost: ['2', 'G'],
    oracleText: '',
    keywords: [],
    counters: {},
    targets: [],
    ...patch,
  }) as ObjectView;

const priority = (...options: PriorityDecision['options'][number][]): PriorityDecision => ({
  id: 'd1',
  seat: 0,
  kind: 'priority',
  options: [{ kind: 'pass' }, ...options],
});

describe('special actions of a hand card', () => {
  const bear = card('Bear', {
    specialActions: [{ kind: 'suspend', cost: ['1', 'B'], counters: 2 }],
  });
  const giant = card('Giant', {
    specialActions: [{ kind: 'foretell', cost: ['2'], castCost: ['1', 'G'] }],
  });

  test('labels and payment prompts', () => {
    expect(specialActionLabel('suspend', bear)).toBe('Suspend 2 — {1}{B}');
    expect(specialActionLabel('foretell', giant)).toBe('Foretell {2}');
    expect(specialActionLabel('suspend', undefined)).toBe('Suspend');
    expect(specialPayPrompt('suspend', ['1', 'B'], 'Bear', bear)).toBe(
      'Pay {1}{B} to suspend Bear with 2 time counters',
    );
    expect(specialPayPrompt('foretell', ['2'], 'Giant', giant)).toBe('Pay {2} to foretell Giant');
    // CR 107.3d: "Suspend X" says X until it is chosen.
    const chronicle = {
      ...bear,
      specialActions: [{ kind: 'suspend' as const, cost: ['X', 'U'], counters: 'X' as const }],
    };
    expect(specialActionLabel('suspend', chronicle)).toBe('Suspend X — {X}{U}');
    expect(specialPayPrompt('suspend', ['2', 'U'], 'Card', chronicle, 2)).toBe(
      'Pay {2}{U} to suspend Card with 2 time counters',
    );
  });

  test('Plot: the label, the prompt and the click that asks instead of acting', () => {
    const charge = card('Charge', { specialActions: [{ kind: 'plot', cost: ['3', 'R'] }] });
    expect(specialActionLabel('plot', charge)).toBe('Plot {3}{R}');
    expect(specialActionLabel('plot', undefined)).toBe('Plot');
    expect(specialPayPrompt('plot', ['3', 'R'], 'Charge', charge)).toBe(
      'Pay {3}{R} to plot Charge',
    );
    const decision = {
      kind: 'priority',
      seat: 0,
      options: [{ kind: 'pass' }, { kind: 'plot', object: charge.id }],
    } as unknown as PriorityDecision;
    expect(playableObjects(decision).has(charge.id)).toBe(true);
  });

  test('Plot from the top of the library: its own plot and the one for its mana cost are two items (CR 702.170a, 702.170f)', () => {
    const top = card('Draw', {
      zone: 'library',
      specialActions: [
        { kind: 'plot', cost: ['1', 'U'] },
        { kind: 'plot', cost: ['2', 'U'], byManaCost: true },
      ],
    });
    const d = priority(
      { kind: 'plot', object: top.id },
      { kind: 'plot', object: top.id, byManaCost: true },
    );
    const items = menuItems(d, top.id, new Map([[top.id, top]]));
    expect(items.map((i) => [i.key, i.label])).toEqual([
      ['plot', 'Plot {1}{U}'],
      ['plot-mana-cost', 'Plot {2}{U}'],
    ]);
    expect(items[1]?.action).toEqual({ kind: 'plot', object: top.id, byManaCost: true });
  });

  test('a card with only a special action is asked about, never acted on by the click', () => {
    const d = priority({ kind: 'suspend', object: 'o1' });
    expect(playableObjects(d).has('o1')).toBe(true);
    const out = clickOutcome(d, 'o1', new Map([['o1', bear]]));
    if (out.kind !== 'menu') throw new Error(out.kind);
    expect(out.items.map((i) => [i.key, i.label])).toEqual([['suspend', 'Suspend 2 — {1}{B}']]);
    expect(out.items[0]?.action).toEqual({ kind: 'suspend', object: 'o1' });
  });

  test('beside the cast, in the menu order: cast first, the special action after', () => {
    const d = priority({ kind: 'castSpell', object: 'o1' }, { kind: 'foretell', object: 'o1' });
    const items = menuItems(d, 'o1', new Map([['o1', giant]]));
    expect(items.map((i) => i.label)).toEqual(['Cast Giant', 'Foretell {2}']);
  });
});

describe('the questions', () => {
  test('suspend and madness', () => {
    expect(castNowPrompt('suspend', 'Bear', undefined)).toBe(
      'Cast Bear now without paying its mana cost? (its last time counter was removed)',
    );
    expect(castNowPrompt('madness', 'Fiend', ['1', 'B'])).toBe(
      'Cast Fiend for its madness cost {1}{B}?',
    );
    expect(castNowButtons('madness', ['1', 'B'])).toEqual({
      yes: 'Cast it for {1}{B}',
      no: "Don't cast it (it goes to the graveyard)",
    });
    expect(castNowButtons('suspend', undefined).no).toBe("Don't cast it (it stays in exile)");
  });

  // CR 702.35a, 119.4 ("Madness—{2}{B}, Pay 8 life."): the life is said with the mana.
  test('a madness cost that pays life says so', () => {
    expect(castNowPrompt('madness', 'Archfiend', ['2', 'B'], 8)).toBe(
      'Cast Archfiend for its madness cost {2}{B} and 8 life?',
    );
    expect(castNowButtons('madness', ['2', 'B'], 8).yes).toBe('Cast it for {2}{B} and 8 life');
  });

  test('miracle: the reveal, then the cast with the cost as the card prints it (D-274)', () => {
    expect(miracleRevealPrompt('Angels', ['X', 'W', 'W'])).toBe(
      'Reveal Angels, the first card you drew this turn, for its miracle trigger (miracle {X}{W}{W})?',
    );
    expect(castNowPrompt('miracle', 'Angels', ['X', 'W', 'W'])).toBe(
      'Cast Angels for its miracle cost {X}{W}{W}?',
    );
    expect(castNowButtons('miracle', ['X', 'W', 'W'])).toEqual({
      yes: 'Cast it for {X}{W}{W}',
      no: "Don't cast it (it stays in your hand)",
    });
  });
});

describe('the two questions of miracle (D-274)', () => {
  const angels = card('Angels', { id: 'o7', types: ['sorcery'] });
  const index = lookupIndexFor([angels]);
  const ask = (purpose: 'miracleReveal' | 'miracle') =>
    optionalAsk(
      {
        id: 'd1',
        seat: 0,
        kind: 'confirmOptional',
        source: 'o7',
        sourceName: 'Angels',
        sourceOracleText: '',
        purpose,
        subject: 'o7',
        cost: [{ kind: 'mana', symbols: ['X', 'W', 'W'] }],
      } as ConfirmOptionalDecision,
      index,
    );

  test('the reveal asks about the card just drawn and cannot be taken back', () => {
    expect(ask('miracleReveal')).toEqual({
      prompt:
        'Reveal Angels, the first card you drew this turn, for its miracle trigger (miracle {X}{W}{W})?',
      yes: 'Reveal it',
      no: "Don't reveal it",
      cancellable: false,
    });
  });

  test('the reveal of the first card drawn names no miracle and cannot be taken back (CR 701.20a)', () => {
    const plain = {
      id: 'd2',
      seat: 0,
      kind: 'confirmOptional',
      source: 'o7',
      sourceName: 'Watcher',
      sourceOracleText: '',
      purpose: 'revealDrawn',
      subject: 'o7',
    } as ConfirmOptionalDecision;
    expect(optionalAsk(plain, index)).toEqual({
      prompt: 'Reveal Angels, the first card you drew this turn?',
      yes: 'Reveal it',
      no: "Don't reveal it",
      cancellable: false,
    });
  });

  test('the cast shows the cost with its X, and declining leaves the card in the hand', () => {
    expect(ask('miracle')).toEqual({
      prompt: 'Cast Angels for its miracle cost {X}{W}{W}?',
      yes: 'Cast it for {X}{W}{W}',
      no: "Don't cast it (it stays in your hand)",
      cancellable: false,
    });
  });
});

describe('the engine abilities on the stack', () => {
  const tick = {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    effect: { kind: 'removeTimeCounter' },
  } as unknown as StackAbility;
  const free = {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    effect: { kind: 'castExiled', mode: 'suspend' },
  } as unknown as StackAbility;
  const mad = {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    effect: { kind: 'castExiled', mode: 'madness' },
  } as unknown as StackAbility;
  const miracle = {
    kind: 'triggered',
    trigger: { kind: 'upkeep', whose: 'you' },
    effect: { kind: 'castExiled', mode: 'miracle' },
  } as unknown as StackAbility;

  test('words', () => {
    expect(laterAbilityWords(tick, 'Bear', true)).toEqual({
      when: 'At the beginning of your upkeep',
      does: 'Remove a time counter from Bear.',
    });
    expect(laterAbilityWords(tick, 'Bear', false)?.when).toBe(
      "At the beginning of the opponent's upkeep",
    );
    // With several opponents it names the player whose upkeep it is (#642).
    expect(laterAbilityWords(tick, 'Bear', false, { seat: 2, viewer: 0, seatCount: 3 })?.when).toBe(
      "At the beginning of Opponent 2's upkeep",
    );
    expect(laterAbilityWords(free, 'Bear', true)?.does).toBe(
      'Cast Bear without paying its mana cost.',
    );
    expect(laterAbilityWords(mad, 'Fiend', true)?.does).toBe('Cast Fiend for its madness cost.');
    expect(laterAbilityWords(miracle, 'Angels', true)).toEqual({
      when: 'When you reveal Angels this way',
      does: 'You may cast Angels for its miracle cost.',
    });
  });

  test('the delayed draw says "the next turn\'s upkeep" only when the source says "next"', () => {
    const delayed = {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'upkeep', whose: 'each' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    } as unknown as StackAbility;
    const text = "You draw a card at the beginning of the next turn's upkeep.";
    expect(delayedWording(delayed, text)).toBe("At the beginning of the next turn's upkeep");
    expect(delayedWording(delayed, 'At the beginning of each upkeep, you draw a card.')).toBeNull();
    expect(dropYou('You draw a card')).toBe('draw a card');
  });

  test('a waiting trigger of a suspended card in exile', () => {
    expect(laterOrderWording(-1, { zone: 'exile', counters: { time: 2 } })).toBe(
      'At the beginning of your upkeep',
    );
    expect(laterOrderWording(-1, { zone: 'exile', counters: {} })).toBeNull();
    expect(laterOrderWording(0, { zone: 'battlefield', counters: {} })).toBeUndefined();
  });

  test('a waiting trigger of a card revealed with miracle, in a hand, shows the card’s own text (D-274)', () => {
    expect(laterOrderWording(-1, { zone: 'hand', counters: {} })).toBeNull();
    expect(laterOrderWording(0, { zone: 'hand', counters: {} })).toBeUndefined();
  });
});

describe('badges and marks', () => {
  test('spells and permanents', () => {
    expect(alternativeBadge({ zone: 'stack', alternative: 'madness' })?.text).toBe('madness');
    expect(alternativeBadge({ zone: 'stack', alternative: 'foretell' })?.text).toBe('foretold');
    expect(alternativeBadge({ zone: 'stack', alternative: 'miracle' })?.text).toBe('miracle');
    expect(alternativeBadge({ zone: 'battlefield', alternative: 'miracle' })).toBeNull();
    expect(alternativeBadge({ zone: 'stack', suspended: true })?.text).toBe('suspended');
    expect(alternativeBadge({ zone: 'battlefield', alternative: 'suspend' })?.text).toBe(
      'suspended',
    );
    expect(alternativeBadge({ zone: 'battlefield', alternative: 'madness' })).toBeNull();
  });

  test('cards in exile', () => {
    const suspended = card('Bear', { zone: 'exile', counters: { time: 2 } });
    const own = card('Giant', {
      zone: 'exile',
      faceDown: true,
      foretold: true,
      alternativeCosts: [{ kind: 'foretell', cost: ['1', 'G'] }],
    });
    const hidden = card('Face-down card', { zone: 'exile', faceDown: true, owner: 1 });
    expect(exileMarks(suspended)).toEqual(['time 2']);
    expect(exileMarks(own)).toEqual(['Foretold']);
    expect(exileMarks(hidden)).toEqual(['face down']);
    expect(exileMarks(card('Plain', { zone: 'exile' }))).toEqual([]);
    expect(laterFacts(hidden, 0).join(' ')).toContain("the opponent's");
    expect(laterFacts(own, 0).join(' ')).toContain('{1}{G}');
    // The castable foretold card is cast for the foretell cost.
    expect(foretellCastLabel(own)).toBe('Cast for {1}{G}');
    const d = priority({ kind: 'castSpell', object: 'o1', alternative: 'foretell' });
    expect(exileBadge(new Set(['o1']), new Map([['o1', own]]), 'o1')).toBe('Cast for {1}{G}');
    expect(exileBadge(new Set(['o1']), new Map([['o1', suspended]]), 'o1')).toBe('Cast from exile');
    expect(playableObjects(d).has('o1')).toBe(true);
  });
});

describe('the facts of a face-down card in exile, with several opponents (#642)', () => {
  const hidden = {
    name: 'Face-down card',
    zone: 'exile',
    faceDown: true,
    owner: 2,
    types: [],
  } as unknown as ObjectView;
  const looked = {
    name: 'Grizzly Bears',
    zone: 'exile',
    owner: 2,
    faceDown: true,
    exiledFaceDown: true,
  } as unknown as ObjectView;

  test('name the numbered owner; two seats keep the words of the 1v1 game', () => {
    expect(laterFacts(hidden, 0, 3).join(' ')).toContain("Opponent 2's");
    expect(laterFacts(looked, 0, 3).join(' ')).toContain("(it is Opponent 2's card)");
    expect(laterFacts(looked, 0).join(' ')).toContain("(it is the opponent's card)");
  });
});
