// "Exile this card from your hand: Add {R}." (Simian Spirit Guide shape): a mana ability that works from the hand (CR 113.6b, 602.5, 605.1a, 605.3). Pins: the card is a mana source
// while it is in the hand, by hand and in an automatic payment, its cost is the exile of the card itself (CR 118.3), and on the battlefield or in another zone it makes no mana.
// Card: SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const GUIDE = 'SYNTHETIC Hand Spirit Guide';
const guide: CardDefinition = singleFace({
  name: GUIDE,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Ape', 'Spirit'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText: 'Exile this card from your hand: Add {R}.',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'exileThis' }],
      production: { kind: 'fixed', mana: ['R'] },
      functionsIn: 'hand',
    },
  ],
});

const table = (where: 'hand' | 'battlefield', lands: number) => {
  const b = scenario({ seats: 2 }).define(guide).seat(0);
  const withCard = where === 'hand' ? b.hand(GUIDE, 'Lightning Bolt') : b.hand('Lightning Bolt');
  const placed = where === 'battlefield' ? withCard.battlefield(GUIDE) : withCard;
  return (
    lands > 0 ? placed.battlefield(...Array.from({ length: lands }, () => 'Mountain')) : placed
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

describe('the card is valid', () => {
  const base = guide.faces[0]?.abilities[0];
  const issues = (a: unknown) =>
    validateCard({
      ...guide,
      faces: [{ ...guide.faces[0], abilities: [a] }],
    } as unknown as CardDefinition).map((i) => i.message);

  test('only the exile of the card itself is its cost, and only from the hand', () => {
    expect(issues(base)).toEqual([]);
    expect(issues({ ...base, functionsIn: undefined })).not.toEqual([]);
    expect(issues({ ...base, cost: [{ kind: 'tap' }] })).not.toEqual([]);
    expect(issues({ ...base, cost: [{ kind: 'exileThis' }, { kind: 'tap' }] })).not.toEqual([]);
  });
});

describe('a mana ability that works from the hand', () => {
  test('tapping the card for mana exiles it and adds the mana (CR 118.3, 605.3b)', () => {
    const g = table('hand', 0);
    g.act(0).tapForMana(GUIDE);
    g.expect.zone(GUIDE, 'exile', { seat: 0 });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['R']);
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
  });

  test('an automatic payment uses it when nothing else pays, and not when a land does', () => {
    const none = table('hand', 0);
    none.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    none.expect.zone(GUIDE, 'exile', { seat: 0 });
    none.passAll();
    none.expect.life(1, 37);
    const land = table('hand', 1);
    land.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    land.expect.zone(GUIDE, 'hand', { seat: 0 });
  });

  test('on the battlefield it makes no mana', () => {
    const g = table('battlefield', 0);
    expect(() => g.act(0).tapForMana(GUIDE)).toThrow();
    g.expect.zone(GUIDE, 'battlefield', { seat: 0 });
  });

  test('it is not a source of the opponent', () => {
    const g = table('hand', 0);
    expect(() => g.act(1).tapForMana(GUIDE)).toThrow();
    g.expect.zone(GUIDE, 'hand', { seat: 0 });
  });
});
