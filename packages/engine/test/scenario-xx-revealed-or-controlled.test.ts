// "As an additional cost to cast this spell, you may reveal a Dragon card from your hand." with "if you revealed a Dragon card or controlled a Dragon as you cast this spell"
// (`revealedOrControlledAsCast`). Pins: CR 118.8 and 601.2b (the optional additional cost), 701.20a (reveal), 603.4 (intervening "if"), 707.10 (a copy keeps the costs paid, but was not
// cast). The Dragon is looked for as the spell is cast, not as the ability resolves. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const DRAGON_FILTER = { subtypes: ['Dragon'] };
const ORATOR = singleFace({
  name: 'SYNTHETIC Dragon Speaker',
  manaCost: ['1', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 0,
  toughness: 4,
  oracleText:
    'As an additional cost to cast this spell, you may reveal a Dragon card from your hand. When this creature enters, if you revealed a Dragon card or controlled a Dragon as you cast this spell, draw a card.',
  additionalCosts: [{ kind: 'behold', filter: DRAGON_FILTER, handOnly: true, optional: true }],
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      interveningIf: { kind: 'revealedOrControlledAsCast', filter: DRAGON_FILTER },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});
const DRAGON = singleFace({
  name: 'SYNTHETIC Young Dragon',
  manaCost: ['4', 'R'],
  types: ['creature'],
  subtypes: ['Dragon'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 4,
  toughness: 4,
  oracleText: '',
});
const RAISE = singleFace({
  name: 'SYNTHETIC Quick Drop In',
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Put a creature card from your hand onto the battlefield.',
  spell: {
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', types: ['creature'], controller: 'you' },
      },
      to: 'battlefield',
    },
  },
});
const SLAY = singleFace({
  name: 'SYNTHETIC Slay',
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Destroy target creature.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});

const ECHO = singleFace({
  name: 'SYNTHETIC Spell Echo',
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Copy target creature spell.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'stack', types: ['creature'] } } },
    ],
    effect: { kind: 'copySpell', spell: { kind: 'target', id: 't1' }, newTargets: 'no' },
  },
});

const board = (hand: readonly string[], battlefield: readonly string[] = []) => {
  const s = scenario({ seats: 3 })
    .define(ORATOR)
    .define(DRAGON)
    .define(RAISE)
    .define(SLAY)
    .define(ECHO);
  s.seat(0)
    .hand(...hand)
    .battlefield('Plains', 'Plains', 'Plains', ...battlefield)
    .library('Island', 'Island', 'Island');
  s.seat(1).battlefield(DRAGON.name);
  s.seat(2);
  return s.at('precombatMain', { active: 0 }).build();
};

const islands = (g: ScenarioGame) => g.find({ name: 'Island', zone: 'hand', seat: 0 }).length;

describe('a bonus for a revealed or a controlled Dragon (CR 601.2b, 603.4)', () => {
  test('revealing a Dragon card gives the bonus, and the card stays in the hand', () => {
    const g = board([ORATOR.name, DRAGON.name]);
    g.act(0).cast(ORATOR.name, { pay: true });
    expect(chooseCardsDecision(g)).toMatchObject({ purpose: 'behold', min: 0, reveal: true });
    g.act(0).chooseCards(DRAGON.name);
    g.passAll();
    g.expect.zone(DRAGON.name, 'hand', { seat: 0 });
    expect(islands(g)).toBe(1);
    g.expect.invariants();
  });

  test('declining the reveal with no Dragon controlled gives nothing: an opponent’s Dragon does not count', () => {
    const g = board([ORATOR.name, DRAGON.name]);
    g.act(0).cast(ORATOR.name, { pay: true });
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(ORATOR.name, 'battlefield', { seat: 0 });
    expect(islands(g)).toBe(0);
  });

  test('with no Dragon card in hand nothing is asked', () => {
    const g = board([ORATOR.name]);
    g.act(0).cast(ORATOR.name, { pay: true });
    g.passAll();
    expect(islands(g)).toBe(0);
  });

  test('controlling a Dragon as the spell is cast gives the bonus, even if it has left by then', () => {
    const g = board([ORATOR.name, SLAY.name], [DRAGON.name]);
    g.act(0).cast(ORATOR.name, { pay: true });
    g.act(0).cast(SLAY.name, { targets: [{ name: DRAGON.name, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(DRAGON.name, 'graveyard', { seat: 0 });
    expect(islands(g)).toBe(1);
  });

  test('a Dragon that arrives after the spell was cast does not count', () => {
    const g = board([ORATOR.name, RAISE.name, DRAGON.name]);
    g.act(0).cast(ORATOR.name, { pay: true });
    g.act(0).chooseCards();
    g.act(0).cast(RAISE.name, { pay: true });
    g.passAll();
    g.expect.zone(DRAGON.name, 'battlefield', { seat: 0 });
    expect(islands(g)).toBe(0);
  });

  test('put onto the battlefield without being cast, there is no bonus', () => {
    const g = board([RAISE.name, ORATOR.name], [DRAGON.name]);
    g.act(0).cast(RAISE.name, { pay: true });
    g.passAll();
    g.expect.zone(ORATOR.name, 'battlefield', { seat: 0 });
    expect(islands(g)).toBe(0);
  });

  test('a copy of the spell has the bonus only for a revealed card (CR 707.10)', () => {
    for (const reveal of [true, false]) {
      const g = board(
        reveal ? [ORATOR.name, ECHO.name, DRAGON.name] : [ORATOR.name, ECHO.name],
        reveal ? [] : [DRAGON.name],
      );
      g.act(0).cast(ORATOR.name, { pay: true });
      if (reveal) g.act(0).chooseCards(DRAGON.name);
      g.act(0).cast(ECHO.name, { targets: [ORATOR.name], pay: true });
      g.passAll();
      // The revealed card: both the copy and the spell draw. The controlled Dragon: only the spell that was cast.
      expect(islands(g)).toBe(reveal ? 2 : 1);
    }
  });
});
