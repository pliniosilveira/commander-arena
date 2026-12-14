// The intervening "if" "if you didn't cast it from your hand" (Phage the Untouchable, CR 601.2a, 603.4, 903.8, 400.7): a REAL card of the golden corpus read through the grammar only (no
// override), defined in an engine scenario and played through applyAction. Rulings (Scryfall, research): in Commander a cast from the command zone is not a cast from the hand; a Phage put
// onto the battlefield from the hand by an effect makes its controller lose. CR text was not in the repository when this was written: only the rules the code already cites are named.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Phage the Untouchable');
if (golden === undefined) throw new Error('Phage the Untouchable is not in the golden corpus');
const PHAGE = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = golden.name;
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const LANDS = ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp'] as const;

const base = (hand: readonly string[]) =>
  scenario({ seats: 3 })
    .define(PHAGE.definition)
    .seat(0)
    .library(...FILLER)
    .hand(...hand)
    .battlefield(...LANDS, 'Island', 'Island', 'Island', 'Island')
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER);

describe('Phage the Untouchable reads', () => {
  test('supported, nothing unparsed, validateCard clean', () => {
    expect(PHAGE.support.status).toBe('supported');
    expect(PHAGE.support.unparsed).toEqual([]);
    expect(validateCard(PHAGE.definition)).toEqual([]);
  });

  test('the enters trigger is an intervening "if" of not wasCast from the hand that loses the game', () => {
    const enters = PHAGE.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'entersBattlefield',
    );
    expect(enters).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      interveningIf: { kind: 'not', term: { kind: 'wasCast', from: 'hand' } },
      effect: { kind: 'loseGame', player: { kind: 'you' } },
    });
  });
});

describe('Phage the Untouchable plays (CR 601.2a, 603.4, 400.7)', () => {
  test('cast from the hand: nobody loses', () => {
    const g = base([NAME]).at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    for (const seat of [0, 1, 2] as const) g.expect.hasLost(seat, false);
  });

  test('cast from the command zone (a commander): its controller loses, the other seats play on', () => {
    const g = scenario({ seats: 3 })
      .define(PHAGE.definition)
      .seat(0)
      .library(...FILLER)
      .commander(NAME)
      .battlefield(...LANDS, 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.hasLost(0, true);
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
  });

  test('put onto the battlefield from the hand by an effect (never cast): its controller loses', () => {
    const g = base(['SYNTHETIC Quick Drop', NAME])
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Quick Drop', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.hasLost(0, true);
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
  });

  test('flickered after being cast from the hand: it is a new object that was not cast, so it loses (CR 400.7)', () => {
    const g = base([NAME, 'SYNTHETIC Delayed Flicker'])
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.hasLost(0, false);
    g.act(0).cast('SYNTHETIC Delayed Flicker', { targets: [{ name: NAME }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.passAll();
    g.expect.hasLost(0, true);
    g.expect.hasLost(1, false);
    g.expect.hasLost(2, false);
  });
});
