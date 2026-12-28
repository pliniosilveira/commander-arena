// The computer players and "you may put it on top of your library instead" (Library of Leng shape, CR 614.1a, 701.9). Cards: SYNTHETIC.
import type { CardDefinition, CardType } from '@commander-arena/engine';
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer } from './casual-helpers';

const card = (
  name: string,
  type: CardType,
  extra: Partial<CardDefinition['faces'][number]> = {},
): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: ['0'],
      supertypes: [],
      types: [type],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [],
      spell: null,
      ...extra,
    },
  ],
  colorIdentity: [],
  support: 'supported',
});

const LIBRARY = card('SYNTHETIC Leng', 'artifact', {
  abilities: [{ kind: 'static', static: { kind: 'discardToLibraryTop' } }],
});
const ROT = card('SYNTHETIC Rot', 'sorcery', {
  spell: {
    targets: [],
    effect: { kind: 'discard', player: { kind: 'eachOpponent' }, count: 2 },
  },
});

function asked() {
  const g = scenario({ seats: 2 })
    .define(LIBRARY)
    .define(ROT)
    .seat(0)
    .hand(ROT.name)
    .seat(1)
    .battlefield(LIBRARY.name)
    .hand('Grizzly Bears', 'Forest')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(ROT.name, { pay: true });
  g.passAll();
  return g;
}

describe('discarded cards that may go on top of the library', () => {
  test('every legal answer the random player is offered is accepted', () => {
    const g = asked();
    const answers = getLegalActions(g.state, 1).filter((a) => a.kind === 'chooseCards');
    expect(answers).toHaveLength(4);
    for (const a of answers) expect(asked().act(1).try.action(a).ok).toBe(true);
  });

  test('the casual player keeps both, the land uppermost while short of lands', async () => {
    const g = asked();
    const a = await answer(g);
    const cards = a.kind === 'chooseCards' ? a.objects : [];
    expect(cards.map((id) => g.state.objects[id]?.zone)).toEqual(['hand', 'hand']);
    expect(cards[0]).toBe(g.id('Forest'));
  });
});
