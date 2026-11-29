// Disguise (CR 702.168, 708.4, 708.2, 116.2b, 708.8): "Disguise [cost]" lets a card be cast as a 2/2 face-down creature with ward {2}, no name, no subtypes and no mana cost by
// paying {3} rather than its mana cost; any time its controller has priority they may turn it face up, a special action, by paying the disguise cost; nothing that has to do
// with entering happens then. Cards are SYNTHETIC (src/cards/fixtures/synthetic-disguise.ts).
import { describe, expect, test } from 'vitest';
import { getView, isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const BEAR = 'SYNTHETIC Disguise Bear'; // {2}{G}{G} 4/4, disguise {1}{G}
const GIVER = 'SYNTHETIC Disguise Giver'; // {2}{W} 1/1, enters: gain 3 life, disguise {W}
const BOLT = 'Lightning Bolt';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

function game(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder) => Builder = (b) => b,
  at: Parameters<Builder['at']>[1] = { active: 0, turn: 3 },
): ScenarioGame {
  return theirs(
    mine(
      scenario()
        .seat(0)
        .life(20)
        .library(...FILLER),
    )
      .seat(1)
      .life(20)
      .library(...FILLER),
  )
    .at('precombatMain', at)
    .build();
}

const lands = (b: Builder, name: string, count: number) => b.battlefield(name, { count });
const resolveTop = (g: ScenarioGame): void => {
  g.pass();
  g.pass();
};

describe('casting a card face down with disguise (CR 702.168a, 702.168c)', () => {
  test('it is offered with the disguise alternative when {3} can be paid, not otherwise', () => {
    const g = game((b) => lands(b.seat(0).hand(BEAR), 'Forest', 3).seat(0));
    g.expect.legal(0, { cast: BEAR, alternative: 'disguise' });
    g.expect.illegal(0, { cast: BEAR }); // {2}{G}{G} needs four mana
    const poor = game((b) => lands(b.seat(0).hand(BEAR), 'Forest', 2).seat(0));
    poor.expect.illegal(0, { cast: BEAR, alternative: 'disguise' });
  });

  test('it costs {3} whatever the mana cost is', () => {
    const g = game((b) => lands(b.seat(0).hand(BEAR), 'Forest', 3).seat(0));
    g.act(0).cast(BEAR, { alternative: 'disguise', pay: true });
    g.expect.tapped('Forest[0]');
    g.expect.tapped('Forest[1]');
    g.expect.tapped('Forest[2]');
    g.expect.invariants();
  });

  test('the spell on the stack is a face-down 2/2 creature with no name, no mana cost and ward {2} (CR 708.4)', () => {
    const g = game((b) => lands(b.seat(0).hand(BEAR), 'Forest', 3).seat(0));
    g.act(0).cast(BEAR, { alternative: 'disguise', pay: true });
    expect(g.object(BEAR).faceDown?.by).toBe('disguise');
    g.expect.derived(BEAR, { types: ['creature'], subtypes: [], colors: [], keywords: ['ward'] });
    g.expect.pt(BEAR, 2, 2);
    g.expect.invariants();
  });

  test('it resolves into a face-down permanent, a 2/2 with ward and nothing else, and its enters ability does not trigger (CR 708.4, 708.3)', () => {
    const g = game((b) => lands(b.seat(0).hand(GIVER), 'Plains', 3).seat(0));
    g.act(0).cast(GIVER, { alternative: 'disguise', pay: true });
    resolveTop(g);
    g.expect.stack([]);
    expect(g.object(GIVER).faceDown?.by).toBe('disguise');
    expect(g.object(GIVER).zone).toBe('battlefield');
    g.expect.pt(GIVER, 2, 2);
    g.expect.derived(GIVER, { keywords: ['ward'] });
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('the same card cast face up enters as itself, with no ward, and its trigger works', () => {
    const g = game((b) => lands(b.seat(0).hand(GIVER), 'Plains', 3).seat(0));
    g.act(0).cast(GIVER, { pay: true });
    resolveTop(g);
    resolveTop(g);
    expect(g.object(GIVER).faceDown).toBeUndefined();
    g.expect.derived(GIVER, { keywords: [] });
    g.expect.life(0, 23);
  });
});

describe('disguise on a land and on an enchantment (CR 702.168a, 708.4)', () => {
  const GROVE = 'SYNTHETIC Disguise Grove'; // land, disguise {2}
  const WARD = 'SYNTHETIC Disguise Ward'; // {1}{W} enchantment, disguise {W}

  test('a land card is cast face down as a creature spell, and turned up it is a land again', () => {
    const g = game((b) => lands(b.seat(0).hand(GROVE), 'Plains', 5).seat(0));
    g.expect.legal(0, { cast: GROVE, alternative: 'disguise' });
    g.act(0).cast(GROVE, { alternative: 'disguise', pay: true });
    resolveTop(g);
    g.expect.pt(GROVE, 2, 2);
    g.expect.derived(GROVE, { types: ['creature'], keywords: ['ward'] });
    g.act(0).turnFaceUp(GROVE, { pay: true });
    g.expect.derived(GROVE, { types: ['land'] });
    g.expect.invariants();
  });

  test('an enchantment card is a face-down creature, then an enchantment for the disguise cost', () => {
    const g = game((b) => lands(b.seat(0).hand(WARD), 'Plains', 4).seat(0));
    g.act(0).cast(WARD, { alternative: 'disguise', pay: true });
    resolveTop(g);
    g.expect.derived(WARD, { types: ['creature'] });
    g.act(0).turnFaceUp(WARD, { pay: true });
    g.expect.derived(WARD, { types: ['enchantment'] });
    g.expect.invariants();
  });
});

describe('the ward of a face-down permanent (CR 702.168a, 702.21a)', () => {
  test('an opponent that targets it is asked to pay {2}', () => {
    const g = game(
      (b) => lands(b.seat(0).hand(BOLT), 'Mountain', 3).seat(0),
      (b) => b.seat(1).battlefield(BEAR, { faceDown: 'disguise' }),
    );
    g.act(0).cast(BOLT, { targets: [BEAR], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    const d = g.state.pending;
    if (d === null || d.kind !== 'confirmOptional') throw new Error('expected confirmOptional');
    expect(d.purpose).toBe('ward');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['2'] }]);
  });

  test('a spell that cannot pay {2} is countered: the bear is not hurt', () => {
    const g = game(
      (b) => lands(b.seat(0).hand(BOLT), 'Mountain', 1).seat(0),
      (b) => b.seat(1).battlefield(BEAR, { faceDown: 'disguise' }),
    );
    g.act(0).cast(BOLT, { targets: [BEAR], pay: true });
    g.passAll();
    g.expect.noEvent({ kind: 'damageDealt' });
    expect(g.object(BEAR).zone).toBe('battlefield');
  });

  test('once turned face up the permanent has no ward', () => {
    const g = game(
      (b) => lands(b.seat(0).hand(BOLT), 'Mountain', 1).seat(0),
      (b) => lands(b.seat(1).battlefield(BEAR, { faceDown: 'disguise' }), 'Forest', 2).seat(1),
    );
    g.act(0).pass();
    g.act(1).turnFaceUp(BEAR, { pay: true });
    g.expect.derived(BEAR, { keywords: [] });
  });
});

describe('turning it face up (CR 702.168d, 116.2b, 708.8)', () => {
  test('for the disguise cost, as a special action: the same object, face up, nothing enters', () => {
    const g = game((b) =>
      lands(b.seat(0).battlefield(GIVER, { faceDown: 'disguise' }), 'Plains', 1).seat(0),
    );
    const id = g.id(GIVER);
    g.expect.legal(0, { turnFaceUp: GIVER });
    g.act(0).turnFaceUp(GIVER, { pay: true });
    expect(g.id(GIVER)).toBe(id);
    expect(g.object(GIVER).faceDown).toBeUndefined();
    g.expect.pt(GIVER, 1, 1);
    g.expect.stack([]);
    g.expect.life(0, 20); // its enters trigger does not happen
    g.expect.invariants();
  });

  test('it costs the disguise cost, not the mana cost', () => {
    const g = game((b) =>
      lands(b.seat(0).battlefield(BEAR, { faceDown: 'disguise' }), 'Forest', 1).seat(0),
    );
    g.expect.illegal(0, { turnFaceUp: BEAR }); // {1}{G} needs two mana
    const two = game((b) =>
      lands(b.seat(0).battlefield(BEAR, { faceDown: 'disguise' }), 'Forest', 2).seat(0),
    );
    two.act(0).turnFaceUp(BEAR, { pay: true });
    two.expect.pt(BEAR, 4, 4);
  });

  test('not by a player who does not control it, in a game of three seats', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .seat(0)
      .battlefield(BEAR, { faceDown: 'disguise' })
      .battlefield('Forest', { count: 2 })
      .seat(1)
      .battlefield('Forest', { count: 2 })
      .seat(2)
      .battlefield('Forest', { count: 2 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(1, { turnFaceUp: BEAR });
    g.expect.illegal(2, { turnFaceUp: BEAR });
    g.expect.legal(0, { turnFaceUp: BEAR });
    g.expect.invariants();
  });

  test('cast, resolve, turn up over a full sequence', () => {
    const g = game((b) => lands(b.seat(0).hand(BEAR), 'Forest', 5).seat(0));
    g.act(0).cast(BEAR, { alternative: 'disguise', pay: true });
    resolveTop(g);
    g.expect.pt(BEAR, 2, 2);
    g.act(0).turnFaceUp(BEAR, { pay: true });
    g.expect.pt(BEAR, 4, 4);
    g.expect.invariants();
  });
});

describe('validation and what the other player sees', () => {
  test('the synthetic disguise cards are valid and the feature is supported', () => {
    for (const name of [BEAR, GIVER, 'SYNTHETIC Disguise Grove', 'SYNTHETIC Disguise Ward']) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
    expect(isFeatureSupported('castAlternative:disguise')).toBe(true);
  });

  test('the opponent sees a face-down spell and permanent as a nameless 2/2, the controller sees the card', () => {
    const g = game((b) => lands(b.seat(0).hand(BEAR), 'Forest', 3).seat(0));
    g.act(0).cast(BEAR, { alternative: 'disguise', pay: true });
    const id = g.id(BEAR);
    const theirs = getView(g.state, 1).stack.find((o) => o.id === id);
    expect(theirs?.name).toMatch(/^Face-down creature/);
    expect(theirs?.hiddenFace).toBeUndefined();
    expect(JSON.stringify(theirs)).not.toContain(BEAR);
    const mine = getView(g.state, 0).stack.find((o) => o.id === id);
    expect(mine?.hiddenFace?.name).toBe(BEAR);
    resolveTop(g);
    const down = getView(g.state, 1).battlefield.find((o) => o.faceDown === true);
    expect(down?.name).toMatch(/^Face-down creature/);
    expect(JSON.stringify(down)).not.toContain(BEAR);
  });
});
