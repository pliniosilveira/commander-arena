// The Graveyard Overdrive deck (issue 116), Disa the Restless: the REAL Oracle text of the golden corpus (taken from the issue) goes through the grammar and is played through
// applyAction. "Whenever a Lhurgoyf permanent card is put into your graveyard from anywhere other than the battlefield, put it onto the battlefield." (CR 603.2, 404.1, 700.4): only
// the graveyard of the controller (a card goes to its owner's), only a card of the Lhurgoyf subtype that is a permanent card, and not from the battlefield. The Lhurgoyf stand-ins are
// SYNTHETIC (named so), with invented power and toughness.
import { readFileSync } from 'node:fs';
import type { Action, GameState } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = GOLDEN.find((c) => c.name === 'Disa the Restless');
if (card === undefined) throw new Error('Disa the Restless is not in the golden corpus');
const DISA = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);

const GOYF = parsed('SYNTHETIC Goyf', 'Creature — Lhurgoyf', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const GOYF_SORCERY = parsed('SYNTHETIC Goyf Spell', 'Sorcery — Lhurgoyf', 'You gain 1 life.', {
  manaCost: '{1}',
});
const MILL_EACH = parsed('SYNTHETIC Mill Each', 'Sorcery', 'Each player mills a card.', {
  manaCost: '{1}',
});
const DISCARD_HAND = parsed('SYNTHETIC Discard Hand', 'Sorcery', 'Discard your hand.', {
  manaCost: '{1}',
});
const KILL = parsed('SYNTHETIC Kill', 'Sorcery', 'Destroy target creature.', { manaCost: '{1}' });
const COUNTER = parsed('SYNTHETIC Counter', 'Instant', 'Counter target spell.', {
  manaCost: '{U}',
});

const FILLER = Array.from({ length: 30 }, () => 'Island');

function settle(g: {
  state: GameState;
  passAll(): unknown;
  legalActions(seat: 0 | 1): readonly Action[];
  choose(seat: 0 | 1, action: Action): unknown;
}) {
  for (let i = 0; i < 16; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as 0 | 1, g.legalActions(d.seat as 0 | 1)[0] as Action);
    } else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

const base = () =>
  scenario({ seats: 3 })
    .define(DISA.definition)
    .define(GOYF)
    .define(BEAR)
    .define(GOYF_SORCERY)
    .define(MILL_EACH)
    .define(KILL)
    .define(DISCARD_HAND)
    .define(COUNTER);

describe('Disa the Restless: a Lhurgoyf permanent card put into your graveyard comes back', () => {
  test('it is supported', () => {
    expect(DISA.support.unparsed).toEqual([]);
    expect(DISA.support.status).toBe('supported');
  });

  test('read as a trigger of your graveyard, from anywhere but the battlefield, of Lhurgoyf permanent cards', () => {
    const triggers = (DISA.definition.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a.trigger] : [],
    );
    expect(triggers[0]).toMatchObject({
      kind: 'putIntoGraveyard',
      who: 'you',
      from: 'notBattlefield',
      filter: { subtypes: ['Lhurgoyf'] },
    });
  });

  test('milled from your library: it is put onto the battlefield', () => {
    const g = base()
      .seat(0)
      .hand(MILL_EACH.name)
      .battlefield(DISA.definition.name)
      .battlefield('Plains', { count: 3 })
      .library(GOYF.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    settle(g);
    expect(g.find({ name: GOYF.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: GOYF.name, zone: 'graveyard' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('discarded from your hand: it is put onto the battlefield', () => {
    const g = base()
      .seat(0)
      .hand(DISCARD_HAND.name, GOYF.name)
      .battlefield(DISA.definition.name)
      .battlefield('Plains', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DISCARD_HAND.name, { pay: true });
    settle(g);
    expect(g.find({ name: GOYF.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('a Lhurgoyf spell that is countered goes to the graveyard from the stack: it is put onto the battlefield', () => {
    const g = base()
      .seat(0)
      .hand(GOYF.name)
      .battlefield(DISA.definition.name)
      .battlefield('Forest', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .hand(COUNTER.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(GOYF.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { pay: true, targets: [GOYF.name] });
    settle(g);
    expect(g.find({ name: GOYF.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: GOYF.name, zone: 'graveyard' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('a Lhurgoyf that dies on the battlefield stays in the graveyard (CR 700.4)', () => {
    const g = base()
      .seat(0)
      .hand(KILL.name)
      .battlefield(DISA.definition.name, GOYF.name)
      .battlefield('Plains', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(KILL.name, { pay: true, targets: [GOYF.name] });
    settle(g);
    expect(g.find({ name: GOYF.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: GOYF.name, zone: 'battlefield' })).toHaveLength(0);
  });

  test('a card that is not a Lhurgoyf stays in the graveyard', () => {
    const g = base()
      .seat(0)
      .hand(MILL_EACH.name)
      .battlefield(DISA.definition.name)
      .battlefield('Plains', { count: 3 })
      .library(BEAR.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    settle(g);
    expect(g.find({ name: BEAR.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
  });

  test('a Lhurgoyf card that is not a permanent card (a sorcery) stays in the graveyard', () => {
    const g = base()
      .seat(0)
      .hand(MILL_EACH.name)
      .battlefield(DISA.definition.name)
      .battlefield('Plains', { count: 3 })
      .library(GOYF_SORCERY.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    settle(g);
    expect(g.find({ name: GOYF_SORCERY.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
  });

  test('a Lhurgoyf milled from an opponent library does not trigger it (3 seats)', () => {
    const g = base()
      .seat(0)
      .hand(MILL_EACH.name)
      .battlefield(DISA.definition.name)
      .battlefield('Plains', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(GOYF.name, ...FILLER)
      .seat(2)
      .library(GOYF.name, ...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_EACH.name, { pay: true });
    settle(g);
    expect(g.find({ name: GOYF.name, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: GOYF.name, zone: 'graveyard', seat: 2 })).toHaveLength(1);
    expect(g.find({ name: GOYF.name, zone: 'battlefield' })).toHaveLength(0);
  });
});
