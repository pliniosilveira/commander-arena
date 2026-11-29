// The Quantum Quandrix deck (issue 188), group E: the REAL Oracle text of Crafty Cutpurse and Theoretical Duplication (the corpus's golden.jsonl) goes through the grammar as a card
// with no override, is defined in an engine scenario and is played through applyAction.
// Crafty Cutpurse (CR 614.1a, 111.2, 614.5, 616.1; the Scryfall rulings of 2018-01-19): each token that would be created under an opponent's control this turn is created under the
// controller's control instead; before the other replacement effects, not retroactive, an attacking token only joins the combat when its new controller is the attacking player.
// Theoretical Duplication (CR 603.7, 603.7c, 603.6a, 514.2): a delayed ability for the turn that copies each nontoken creature an opponent's controls as it enters.
// Every test that names an opponent is played at three seats too (CR 102.2: every other player is an opponent).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const CUTPURSE = real('Crafty Cutpurse');
const DUPLICATION = real('Theoretical Duplication');
const MUSTER = 'SYNTHETIC Muster Call'; // sorcery: two tapped 1/1 Soldier creature tokens
const REIGN = 'SYNTHETIC Token Reign'; // a permanent: tokens created under its controller's control are created twice over
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 8 }, () => 'Island');

const soldiers = (g: ScenarioGame) =>
  g.state.battlefield
    .map((id) => g.state.objects[id])
    .filter((o) => o?.token?.characteristics.name === 'Soldier');
const controlledBy = (g: ScenarioGame, seat: number) =>
  soldiers(g).filter((o) => o?.controller === seat).length;
const ownedBy = (g: ScenarioGame, seat: number) =>
  soldiers(g).filter((o) => o?.owner === seat).length;

/**
 * Seat 1's turn, precombat main. `others` are the seats that are not 0 or 1 (three seats: seat 2 too). Seat 0 holds the Cutpurse and the Duplication with lands for one of them,
 * seat 1 holds Muster Call and the Bears.
 */
function board(
  seats: 2 | 3,
  setup?: (b: ReturnType<typeof scenario>) => void,
  active: 0 | 1 | 2 = 1,
) {
  const b = scenario({ seats }).define(CUTPURSE).define(DUPLICATION);
  b.seat(0)
    .library(...LIB)
    .hand(CUTPURSE.name, DUPLICATION.name)
    .battlefield('Island', { count: 4 })
    .seat(1)
    .library(...LIB)
    .hand(MUSTER, BEARS)
    .battlefield('Plains', { count: 4 })
    .battlefield('Forest', { count: 2 });
  if (seats === 3) b.seat(2).library(...LIB);
  setup?.(b);
  b.at('precombatMain', { active });
  return b.build();
}

/** The players before seat 0 pass priority with an empty stack, so that seat 0 may flash something in; the stack is then resolved and the active player has priority again. */
const flash = (g: ScenarioGame, card: string) => {
  while (g.deciding !== 0) g.pass(g.deciding);
  g.act(0).cast(card, { pay: true });
  g.passAll();
};

describe('the cards read as supported and are valid', () => {
  test.each([CUTPURSE, DUPLICATION])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('Crafty Cutpurse is Flash with an enters trigger that redirects the opponents’ tokens', () => {
    const abilities = CUTPURSE.faces[0]?.abilities ?? [];
    expect(abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'flash')).toBe(true);
    expect(
      abilities.some((a) => a.kind === 'triggered' && a.effect.kind === 'redirectOpponentTokens'),
    ).toBe(true);
  });
});

describe('lowering', () => {
  test('Theoretical Duplication is a delayed ability for the turn about a nontoken creature of an opponent', () => {
    expect(DUPLICATION.faces[0]?.spell?.effect).toEqual({
      kind: 'delayedEntersTurn',
      filter: { types: ['creature'], token: false, controller: 'opponent' },
      effect: {
        kind: 'createToken',
        token: { kind: 'copyOf', object: { kind: 'triggerSubject' } },
        count: 1,
      },
    });
  });

  test('a delayed enters ability may not name a zone', () => {
    const face = DUPLICATION.faces[0];
    if (face?.spell === undefined || face.spell === null) throw new Error('no spell');
    const bad = {
      ...DUPLICATION,
      faces: [
        {
          ...face,
          spell: {
            ...face.spell,
            effect: {
              kind: 'delayedEntersTurn',
              filter: { types: ['creature'], zone: 'graveyard' },
              effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
            },
          },
        },
      ],
    } as unknown as CardDefinition;
    expect(validateCard(bad)).not.toEqual([]);
  });
});

describe('Crafty Cutpurse: tokens an opponent would create (CR 614.1a, 111.2)', () => {
  test.each([2, 3] as const)('baseline with %i seats: an opponent’s tokens are theirs', (seats) => {
    const g = board(seats);
    g.act(1).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 1)).toBe(2);
    expect(controlledBy(g, 0)).toBe(0);
  });

  test.each([2, 3] as const)(
    'with %i seats: the tokens are created under the Cutpurse controller’s control, still owned by their creator',
    (seats) => {
      const g = board(seats);
      flash(g, CUTPURSE.name);
      g.act(1).cast(MUSTER, { pay: true });
      g.passAll();
      expect(controlledBy(g, 0)).toBe(2);
      expect(controlledBy(g, 1)).toBe(0);
      // CR 111.2: the player who creates a token owns it.
      expect(ownedBy(g, 1)).toBe(2);
      // What the instruction said about the tokens still applies to them: tapped.
      for (const o of soldiers(g)) expect(o?.tapped).toBe(true);
      g.expect.invariants();
    },
  );

  test('at three seats the tokens of every opponent are redirected, whichever of them creates them', () => {
    const g = board(3, (b) => b.seat(2).hand(MUSTER).battlefield('Plains', { count: 2 }), 2);
    flash(g, CUTPURSE.name);
    g.act(2).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 0)).toBe(2);
    expect(ownedBy(g, 2)).toBe(2);
    expect(controlledBy(g, 2)).toBe(0);
    expect(controlledBy(g, 1)).toBe(0);
  });

  test('the controller’s own tokens are not changed', () => {
    const g = board(2, (b) => b.seat(0).hand(MUSTER).battlefield('Plains', { count: 2 }), 0);
    g.act(0).cast(CUTPURSE.name, { pay: true });
    g.passAll();
    g.act(0).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 0)).toBe(2);
    expect(ownedBy(g, 0)).toBe(2);
  });

  test('it is not retroactive: tokens that were already created stay with their controller', () => {
    const g = board(2);
    g.act(1).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 1)).toBe(2);
    flash(g, CUTPURSE.name);
    expect(controlledBy(g, 1)).toBe(2);
    expect(controlledBy(g, 0)).toBe(0);
  });

  test('it ends with the turn (CR 514.2)', () => {
    const g = board(2);
    flash(g, CUTPURSE.name);
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'tokensRedirected')).toBe(true);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'tokensRedirected')).toBe(false);
  });
});

describe('Crafty Cutpurse: it applies before the other replacement effects (CR 616.1, the ruling of 2018-01-19)', () => {
  test('an opponent’s doubling no longer applies to the token: two tokens, not four', () => {
    const g = board(2, (b) => b.seat(1).battlefield(REIGN));
    // Baseline: with no Cutpurse the opponent's doubling makes four.
    const baseline = board(2, (b) => b.seat(1).battlefield(REIGN));
    baseline.act(1).cast(MUSTER, { pay: true });
    baseline.passAll();
    expect(controlledBy(baseline, 1)).toBe(4);
    flash(g, CUTPURSE.name);
    g.act(1).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 0)).toBe(2);
    expect(controlledBy(g, 1)).toBe(0);
  });

  test('the doubling of the Cutpurse’s controller does apply to the token created for them', () => {
    const g = board(2, (b) => b.seat(0).battlefield(REIGN));
    flash(g, CUTPURSE.name);
    g.act(1).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 0)).toBe(4);
    expect(controlledBy(g, 1)).toBe(0);
  });
});

describe('Crafty Cutpurse: each player has resolved one (the rulings of 2018-01-19)', () => {
  test('in two seats the token enters under the creator’s control', () => {
    const g = board(2, (b) => b.seat(1).hand(CUTPURSE.name).battlefield('Island', { count: 4 }));
    // Seat 1 resolves its own Cutpurse first, then seat 0 flashes in another one.
    g.act(1).cast(CUTPURSE.name, { pay: true });
    g.passAll();
    flash(g, CUTPURSE.name);
    g.act(1).cast(MUSTER, { pay: true });
    g.passAll();
    // Seat 0's effect moves the token to seat 0, then seat 1's moves it back: each is used once (CR 614.5).
    expect(controlledBy(g, 1)).toBe(2);
    expect(controlledBy(g, 0)).toBe(0);
    expect(ownedBy(g, 1)).toBe(2);
  });
});

describe('Crafty Cutpurse: tapped and attacking tokens (the ruling of 2018-01-19)', () => {
  const hero = real('Hero of Bladehold');

  const attack = (withCutpurse: boolean) => {
    const b = scenario({ seats: 2 }).define(CUTPURSE).define(hero);
    b.seat(0)
      .library(...LIB)
      .hand(CUTPURSE.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIB)
      .battlefield(hero.name)
      .at('precombatMain', { active: 1 });
    const g = b.build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: hero.name }]);
    g.act(1).orderTriggers(0, 1);
    if (withCutpurse) {
      // Hero's trigger is on the stack; the Cutpurse is cast in response and resolves first.
      g.pass(1);
      g.act(0).cast(CUTPURSE.name, { pay: true });
    }
    g.passAll();
    return g;
  };

  test('baseline: the opponent’s Soldiers are tapped and attacking', () => {
    const g = attack(false);
    expect(controlledBy(g, 1)).toBe(2);
    const attackers = g.state.combat?.attackers.map((a) => a.object) ?? [];
    for (const o of soldiers(g)) expect(attackers).toContain(o?.id);
  });

  test('with the Cutpurse the Soldiers are created tapped, under its controller, and are not attacking', () => {
    const g = attack(true);
    expect(controlledBy(g, 0)).toBe(2);
    const attackers = g.state.combat?.attackers.map((a) => a.object) ?? [];
    for (const o of soldiers(g)) {
      expect(o?.tapped).toBe(true);
      expect(attackers).not.toContain(o?.id);
    }
  });
});

describe('Theoretical Duplication (CR 603.7, 603.6a)', () => {
  test.each([2, 3] as const)(
    'with %i seats: a nontoken creature an opponent controls that enters this turn is copied',
    (seats) => {
      const g = board(seats);
      flash(g, DUPLICATION.name);
      g.act(1).cast(BEARS, { pay: true });
      g.passAll();
      // The Bears resolve, the delayed ability triggers and its token is created under seat 0's control.
      g.passAll();
      const copies = g.state.battlefield
        .map((id) => g.state.objects[id])
        .filter((o) => o?.token?.characteristics.name === BEARS);
      expect(copies.length).toBe(1);
      expect(copies[0]?.controller).toBe(0);
      expect(copies[0]?.owner).toBe(0);
      g.expect.zone(BEARS, 'battlefield', { seat: 1, count: 1 });
    },
  );

  test('a token creature does not trigger it (nontoken), and neither does the controller’s own creature', () => {
    const g = board(2, (b) => b.seat(0).hand(BEARS).battlefield('Forest', { count: 2 }));
    flash(g, DUPLICATION.name);
    g.act(1).cast(MUSTER, { pay: true });
    g.passAll();
    expect(controlledBy(g, 1)).toBe(2);
    expect(g.state.stack.length).toBe(0);
    g.expect.zone(BEARS, 'battlefield', { count: 0 });
  });

  test('every opponent’s creature is copied at three seats', () => {
    const g = board(3, (b) => b.seat(2).hand(BEARS).battlefield('Forest', { count: 2 }));
    flash(g, DUPLICATION.name);
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    g.passAll();
    const copies = g.state.battlefield
      .map((id) => g.state.objects[id])
      .filter((o) => o?.token?.characteristics.name === BEARS);
    expect(copies.map((o) => o?.controller)).toEqual([0]);
  });

  test('a creature that entered before the spell resolved is not copied', () => {
    const g = board(2);
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    flash(g, DUPLICATION.name);
    const copies = g.state.battlefield
      .map((id) => g.state.objects[id])
      .filter((o) => o?.token?.characteristics.name === BEARS);
    expect(copies.length).toBe(0);
  });

  test('it ends with the turn (CR 514.2)', () => {
    const g = board(2);
    flash(g, DUPLICATION.name);
    expect(g.state.delayedTriggers.length).toBe(1);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.delayedTriggers.length).toBe(0);
  });
});
