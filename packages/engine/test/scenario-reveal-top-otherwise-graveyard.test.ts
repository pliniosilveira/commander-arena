// `revealTop` with `otherwiseTo: 'graveyard'` and `otherwiseOptional` ("Whenever ~ attacks, reveal the top card of your library. If it's a creature card with mana value 3 or less, put it
// into your hand. Otherwise, you may put it into your graveyard.", Kellan, Daring Traveler). Pins: CR 701.20a (the revealed card stays in the library unless moved), CR 608.2d (the "may" of
// the player who revealed it), CR 202.3 (the mana value compared). Ruling: a card not put into the hand and not put into the graveyard stays on top. The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing';

const TRAVELER = singleFace({
  name: 'SYNTHETIC Daring Traveler',
  manaCost: ['1', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 3,
  oracleText:
    "Whenever this creature attacks, reveal the top card of your library. If it's a creature card with mana value 3 or less, put it into your hand. Otherwise, you may put it into your graveyard.",
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'revealTop',
        player: { kind: 'you' },
        ifMatches: { types: ['creature'], manaValue: { cmp: 'atMost', value: 3 } },
        to: 'hand',
        otherwiseTo: 'graveyard',
        otherwiseOptional: true,
      },
    } satisfies Ability,
  ],
});

const LIB = ['Island', 'Island', 'Island'];

function attackWith(top: string, seats = 2) {
  let b = scenario({ seats })
    .define(TRAVELER)
    .seat(0)
    .battlefield(TRAVELER.name)
    .library(top, ...LIB);
  for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIB);
  const g = b.build();
  g.advanceTo('declareAttackers');
  g.act(0).attack(TRAVELER.name, { player: 1 });
  for (let s = 0; s < seats; s++) g.pass();
  return g;
}

const topOf = (g: ReturnType<typeof attackWith>, seat: number) => {
  const id = g.state.seats[seat]?.library[0];
  return id === undefined ? undefined : g.state.objects[id];
};

describe('reveal the top card; a small creature goes to the hand, another card may go to the graveyard', () => {
  test('the definition is valid', () => {
    expect(validateCard(TRAVELER)).toEqual([]);
  });

  test('a creature card with mana value 3 or less goes into the hand, with no question', () => {
    const g = attackWith('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(
      g.events.some((e) => e.kind === 'cardsRevealed' && e.names.includes('Grizzly Bears')),
    ).toBe(true);
  });

  test('another card: accepted, it goes into the graveyard', () => {
    const g = attackWith('Forest');
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
  });

  test('another card: declined, it stays on top (ruling)', () => {
    const g = attackWith('Forest');
    g.act(0).decline();
    g.expect.zone('Forest', 'library', { seat: 0 });
    expect(topOf(g, 0)?.card).toBe(
      g.state.objects[g.id({ name: 'Forest', zone: 'library' })]?.card,
    );
  });

  test('a creature card with mana value above 3 is another card (three seats)', () => {
    const g = attackWith('Serra Angel', 3);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
  });

  test('a validator refuses the graveyard without `to`', () => {
    const ability = TRAVELER.faces[0]?.abilities[0];
    if (ability?.kind !== 'triggered' || ability.effect.kind !== 'revealTop')
      throw new Error('shape');
    const { to: _to, ...rest } = ability.effect;
    const bad = {
      ...TRAVELER,
      faces: [
        {
          ...TRAVELER.faces[0],
          abilities: [
            {
              ...ability,
              effect: { ...rest, onMatch: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
            },
          ],
        },
      ],
    } as never;
    expect(
      validateCard(bad)
        .map((i) => i.message)
        .join('|'),
    ).toContain('otherwiseTo');
  });
});
