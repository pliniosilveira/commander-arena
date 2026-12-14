// A permanent gives the cards of its controller's graveyard retrace (CR 702.81a, 613.1f, 604.3): "Merfolk and Druid cards in your graveyard have retrace." The Oracle text of a creature
// (a card named SYNTHETIC, the wording is that of the real card) goes through the grammar and is played through applyAction, so the node the parser writes is what the engine runs.
import { type Action, getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const LINE = 'Merfolk and Druid cards in your graveyard have retrace.';
const HISTORIAN = parsed('SYNTHETIC Retrace Historian', 'Creature — Merfolk Druid', LINE, {
  manaCost: '{2}{G}',
  power: '3',
  toughness: '2',
  colors: ['G'],
});
const MERFOLK = parsed('SYNTHETIC Plain Merfolk', 'Creature — Merfolk Wizard', '', {
  manaCost: '{1}{U}',
  power: '1',
  toughness: '1',
  colors: ['U'],
});
const DRUID = parsed('SYNTHETIC Plain Druid', 'Creature — Elf Druid', '', {
  manaCost: '{1}{G}',
  power: '1',
  toughness: '1',
  colors: ['G'],
});
const BEAR = parsed('SYNTHETIC Plain Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});

describe('the line reads as the engine node', () => {
  test('two creature types', () => {
    expect(readAll(LINE, 'creature').abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordFromManaCost',
          what: { anyOf: [{ subtypes: ['Merfolk'] }, { subtypes: ['Druid'] }] },
          grant: { kind: 'retrace' },
        },
      },
    ]);
  });

  test('wordings the engine does not run stay dropped, whole', () => {
    const lines = [
      'Merfolk and Druid cards in your hand have retrace.',
      'Merfolk and Druid cards in your graveyard have flashback.',
      'Merfolk, Druid, and Elves cards in your graveyard have retrace.',
    ];
    for (const text of lines)
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
  });
});

const retraceOptions = (state: Parameters<typeof getLegalActions>[0]): Action[] =>
  getLegalActions(state, 0).filter((a) => a.kind === 'castSpell' && a.alternative === 'retrace');

function board(withHistorian: boolean) {
  let b = scenario()
    .define(HISTORIAN)
    .define(MERFOLK)
    .define(DRUID)
    .define(BEAR)
    .seat(0)
    .graveyard(MERFOLK.name, DRUID.name, BEAR.name)
    .hand('Forest')
    .battlefield('Island', { count: 2 })
    .battlefield('Forest', { count: 2 })
    .library('Forest', 'Forest');
  if (withHistorian) b = b.battlefield(HISTORIAN.name);
  return b.seat(1).library('Forest').at('precombatMain', { active: 0 }).build();
}

describe('played', () => {
  test('a Merfolk card and a Druid card are cast from the graveyard, a Bear card is not', () => {
    const g = board(true);
    const options = retraceOptions(g.state);
    expect(options).toHaveLength(2);
    g.expect.illegal(0, { cast: BEAR.name, alternative: 'retrace' });
  });

  test('without the permanent nothing is offered', () => {
    expect(retraceOptions(board(false).state)).toEqual([]);
  });

  test('the card is cast for its mana cost and a discarded land card (CR 702.81a)', () => {
    const g = board(true);
    g.act(0).cast(MERFOLK.name, { alternative: 'retrace', pay: true });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.pass();
    g.pass();
    g.expect.zone(MERFOLK.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with no land card in hand there is no retrace', () => {
    const g = scenario()
      .define(HISTORIAN)
      .define(MERFOLK)
      .seat(0)
      .graveyard(MERFOLK.name)
      .battlefield(HISTORIAN.name)
      .battlefield('Island', { count: 2 })
      .library('Forest')
      .seat(1)
      .library('Forest')
      .at('precombatMain', { active: 0 })
      .build();
    expect(retraceOptions(g.state)).toEqual([]);
  });

  test("a card of an opponent's graveyard does not get retrace from this permanent", () => {
    const g = scenario()
      .define(HISTORIAN)
      .define(MERFOLK)
      .seat(0)
      .hand('Forest')
      .battlefield(HISTORIAN.name)
      .battlefield('Island', { count: 2 })
      .library('Forest')
      .seat(1)
      .graveyard(MERFOLK.name)
      .library('Forest')
      .at('precombatMain', { active: 0 })
      .build();
    expect(retraceOptions(g.state)).toEqual([]);
  });
});

// Six (CR 702.81a, 611.3a, 613.1f): "During your turn, nonland permanent cards in your graveyard have retrace."
const SIX_LINE = 'During your turn, nonland permanent cards in your graveyard have retrace.';
const SIX = parsed('SYNTHETIC Retrace Treefolk', 'Legendary Creature — Treefolk', SIX_LINE, {
  manaCost: '{2}{G}',
  power: '2',
  toughness: '4',
  colors: ['G'],
});
const SPELL = parsed('SYNTHETIC Plain Sorcery', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{1}{G}',
  colors: ['G'],
});
const ARTIFACT_LAND = parsed('SYNTHETIC Plain Artifact Land', 'Artifact Land', '{T}: Add {G}.', {});

describe('the "During your turn" line reads as the engine node', () => {
  test('nonland permanent cards, in your turn', () => {
    expect(readAll(SIX_LINE, 'creature').abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantKeywordFromManaCost',
          what: {
            anyOf: [
              { types: ['artifact'] },
              { types: ['creature'] },
              { types: ['enchantment'] },
              { types: ['planeswalker'] },
              { types: ['battle'] },
            ],
            notTypes: ['land'],
          },
          grant: { kind: 'retrace' },
        },
        condition: { kind: 'yourTurn' },
      },
    ]);
  });

  test('wordings the engine does not run stay dropped, whole', () => {
    const lines = [
      'During an opponent’s turn, nonland permanent cards in your graveyard have retrace.',
      'During your turn, permanent cards in your graveyard have retrace.',
      'During your turn, nonland permanent cards in your hand have retrace.',
    ];
    for (const text of lines)
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
  });
});

describe('played', () => {
  function sixBoard(active: 0 | 1) {
    return scenario()
      .define(SIX)
      .define(MERFOLK)
      .define(SPELL)
      .define(ARTIFACT_LAND)
      .seat(0)
      .graveyard(MERFOLK.name, SPELL.name, ARTIFACT_LAND.name, 'Forest')
      .hand('Forest')
      .battlefield(SIX.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .library('Forest', 'Forest')
      .seat(1)
      .library('Forest')
      .at('precombatMain', { active })
      .build();
  }

  test('on your turn a nonland permanent card is cast from the graveyard; a spell and a land card are not', () => {
    const g = sixBoard(0);
    expect(retraceOptions(g.state)).toHaveLength(1);
    g.expect.illegal(0, { cast: SPELL.name, alternative: 'retrace' });
    g.expect.illegal(0, { cast: ARTIFACT_LAND.name, alternative: 'retrace' });
  });

  test('on an opponent’s turn nothing is offered (CR 611.3a)', () => {
    expect(getLegalActions(sixBoard(1).state, 0).filter((a) => a.kind === 'castSpell')).toEqual([]);
  });
});
