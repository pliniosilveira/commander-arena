// "Whenever ~ attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay
// life equal to its mana value rather than pay its mana cost." (Gwenom, Remorseless): the rule `effect.may-look-and-play-top-pay-life`, its lowering to the engine's
// `grantPlayFromLibraryTop`, and the parsed card played through applyAction. Pins: CR 401.5, 305.1, 601.3, 118.9, 611.2a. The card is SYNTHETIC; its wording is the real card's.
import { getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  'Deathtouch, lifelink\nWhenever ~ attacks, until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.';

const GWENOM = parsed('SYNTHETIC Gwenom Echo', 'Legendary Creature — Symbiote Spider Hero', TEXT, {
  manaCost: '{3}{B}{B}',
  power: '4',
  toughness: '4',
  colors: ['B'],
});

describe('effect.may-look-and-play-top-pay-life', () => {
  test('the card is read whole and valid', () => {
    expect(validateCard(GWENOM)).toEqual([]);
    const trigger = GWENOM.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'grantPlayFromLibraryTop',
        player: { kind: 'you' },
        look: true,
        lifeForMana: true,
        duration: 'untilEndOfTurn',
      },
    });
  });

  test('once it attacks, the top card is seen and an instant there is cast for life', () => {
    const g = scenario()
      .define(GWENOM)
      .seat(0)
      .life(20)
      .battlefield(GWENOM.name)
      .library('Lightning Bolt', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains')
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    expect(getView(g.state, 0).seats[0]?.libraryTop).toBeUndefined();
    g.act(0).attack([GWENOM.name]);
    g.passAll();
    expect(getView(g.state, 0).seats[0]?.libraryTop?.name).toBe('Lightning Bolt');
    expect(g.act(0).try.cast({ name: 'Lightning Bolt', zone: 'library', seat: 0 }).ok).toBe(false);
    g.act(0).cast(
      { name: 'Lightning Bolt', zone: 'library', seat: 0 },
      { alternative: 'lifeForMana', targets: [{ player: 1 }] },
    );
    g.expect.life(0, 19);
    g.passAll();
    g.expect.life(1, 17);
    g.expect.invariants();
  });
});
