// Open into Wonder: the REAL Oracle text (the corpus's golden.jsonl, from the deck-support issue) goes through the grammar as a card with no override and is played through applyAction
// with three seats, so the nodes the parser writes are what the engine runs. The board is the engine's own fixtures. Pins: CR 107.3a and 601.2b-c (X is announced, then exactly X
// targets), CR 509.1b (the creatures can't be blocked), CR 611.2a (the effects last the turn), CR 608.2c ("those creatures" are the targets of the sentence before), CR 603.2 (the
// granted trigger fires when a creature deals combat damage to a player). CR rules not looked up in the CR text (it is not in this checkout): none beyond those already cited in the code.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, read } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const WONDER = real('Open into Wonder');
const NAME = WONDER.name;
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const SPIDER = 'Giant Spider'; // a 2/4 with reach, blocks anything it can
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

const start = (islands = 4) =>
  scenario({ seats: 3 })
    .define(WONDER)
    .seat(0)
    .hand(NAME)
    .library(...LIBRARY)
    .battlefield('Island', { count: islands })
    .battlefield(BEARS)
    .battlefield(ELVES)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(SPIDER)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(SPIDER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Open into Wonder: "X target creatures can\'t be blocked this turn. Until end of turn, those creatures gain ..."', () => {
  test('the card is valid; the slot is countX and the grant reads the same slot', () => {
    expect(validateCard(WONDER)).toEqual([]);
    const spell = WONDER.faces[0]?.spell;
    expect(spell?.x).toBe(true);
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        countX: true,
      },
    ]);
    expect(spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'restrict', objects: { kind: 'target', id: 't1' }, restriction: 'cantBeBlocked' },
        { kind: 'grantAbility', objects: { kind: 'target', id: 't1' } },
      ],
    });
  });

  test('X = 2: both creatures are unblockable and each draws a card when it hits a player', () => {
    const g = start();
    g.act(0).cast(NAME);
    g.expect.pending('chooseX', 0);
    g.act(0).chooseX(2);
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(BEARS, ELVES);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: BEARS, seat: 0 }, target: { player: 1 } },
      { attacker: { name: ELVES, seat: 0 }, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    // The Spiders could block, but neither attacker can be blocked: no blocker is offered.
    g.advanceTo('combatDamage');
    // Two triggers (one per creature) are ordered, then both resolve.
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 39);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'hand' && o.owner === 0),
    ).toHaveLength(2);
    g.expect.invariants();
  });

  test('a creature that was not a target can be blocked and draws nothing', () => {
    const g = start();
    g.act(0).cast(NAME);
    g.act(0).chooseX(1);
    g.act(0).chooseTargets(BEARS);
    g.act(0).payAuto();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: { name: BEARS, seat: 0 }, target: { player: 1 } },
      { attacker: { name: ELVES, seat: 0 }, target: { player: 1 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: { name: SPIDER, seat: 1 }, attacker: { name: ELVES, seat: 0 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    // The Elves were blocked and died; the Bears hit for 2 and drew.
    g.expect.life(1, 38);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'hand' && o.owner === 0),
    ).toHaveLength(1);
  });

  test('X = 0 chooses no target and does nothing', () => {
    const g = start();
    g.act(0).cast(NAME);
    g.act(0).chooseX(0);
    g.expect.pending('payMana', 0);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
  });
});

describe('"X target creatures" in the restriction rule, and what it does not read (SYNTHETIC)', () => {
  test('a lone restriction sentence reads, with the X of the spell', () => {
    const parsed = read("X target creatures can't block this turn.", 'sorcery');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.spell?.targets).toMatchObject([{ countX: true }]);
    expect(parsed.spell?.x).toBe(true);
  });

  test('other counts and other nouns stay unread', () => {
    for (const text of [
      "X target creature can't be blocked this turn.",
      "X target creatures or planeswalkers can't be blocked this turn.",
      "Two target creatures can't be blocked this turn.",
      "X target creatures can't attack this turn.",
    ]) {
      expect(dropped(text, 'sorcery').reason, text).toBeDefined();
    }
  });

  test('"those creatures" with no earlier group is not bound to anything', () => {
    const parsed = read(
      'Until end of turn, those creatures gain "Whenever ~ deals combat damage to a player, draw a card."',
      'sorcery',
    );
    expect(parsed.spell).toBeNull();
  });
});
