// "You may discard a creature card. When you do, ..." (Dokuchi Silencer): a discard of a number of cards of one kind (`discard.cards` with a count, CR 701.9, 608.2c). Only the
// cards of the hand the filter matches may be chosen; with fewer of them than asked, those are discarded; with none, nothing is, so a "when you do" does not trigger
// (CR 603.12). Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Creature Discard';
const spell = singleFace({
  name: SPELL,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Discard a creature card.',
  spell: {
    effect: { kind: 'discard', player: { kind: 'you' }, count: 1, cards: { types: ['creature'] } },
  },
});

const REFLEXIVE = 'SYNTHETIC Discard Reflexive';
const reflexive = singleFace({
  name: REFLEXIVE,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'You may discard a creature card. When you do, you gain 3 life.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'may',
          effect: {
            kind: 'discard',
            player: { kind: 'you' },
            count: 1,
            cards: { types: ['creature'] },
          },
        },
        {
          kind: 'reflexive',
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
        },
      ],
    },
  },
});

const game = (name: string, ...hand: string[]) =>
  scenario()
    .define(spell)
    .define(reflexive)
    .seat(0)
    .hand(name, ...hand)
    .battlefield('Swamp')
    .library('Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains')
    .at('precombatMain', { active: 0 })
    .build();

describe('discard a card of a kind', () => {
  test('the cards are valid', () => {
    expect(validateCard(spell)).toEqual([]);
  });

  test('only the creature cards of the hand are offered', () => {
    const g = game(SPELL, 'Grizzly Bears', 'Raging Goblin', 'Lightning Bolt');
    g.act(0).cast(SPELL).pay();
    g.passAll();
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' ? [d.legal.length, d.min, d.max] : null).toEqual([2, 1, 1]);
    g.act(0).chooseCards('Raging Goblin');
    g.expect.zone('Raging Goblin', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('one creature card: it is discarded, the other cards stay', () => {
    const g = game(SPELL, 'Grizzly Bears', 'Lightning Bolt', 'Divination');
    g.act(0).cast(SPELL).pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
  });

  test('no creature card: nothing is discarded', () => {
    const g = game(SPELL, 'Lightning Bolt');
    g.act(0).cast(SPELL).pay();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
  });

  test('"when you do" follows only a discard that happened (CR 603.12)', () => {
    const g = game(REFLEXIVE, 'Grizzly Bears');
    g.act(0).cast(REFLEXIVE).pay();
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.life(0, 43);

    const h = game(REFLEXIVE, 'Lightning Bolt');
    h.act(0).cast(REFLEXIVE).pay();
    h.passAll();
    if (h.state.pending?.kind === 'confirmOptional') h.act(0).accept();
    h.passAll();
    h.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    h.expect.life(0, 40);
  });
});
