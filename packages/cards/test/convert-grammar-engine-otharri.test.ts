// Otharri, Suns' Glory (Rebellion Rising deck, issue 153): "Whenever ~ attacks, you get an experience counter. Then create a 2/2 red Rebel creature token that's tapped and attacking
// for each experience counter you have." and "{2}{R}{W}, Tap an untapped Rebel you control: Return this card from your graveyard to the battlefield tapped." The text is read through the
// grammar only (SYNTHETIC card around the real Oracle text) and played through applyAction.
// Pins: CR 122.1 (Counters: experience), CR 508.4 (a creature put onto the battlefield attacking is never declared), CR 608.2c (the count is read as the instruction runs), CR 113.6b
// (an ability that works from the graveyard), CR 118.3 and 602.2 (a cost that taps another permanent), CR 110.5b (a token that enters tapped).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const OTHARRI: CardDefinition = parsed(
  'SYNTHETIC Otharri',
  'Legendary Creature — Phoenix',
  'Flying, lifelink, haste\nWhenever ~ attacks, you get an experience counter. Then create a 2/2 red Rebel creature token that’s tapped and attacking for each experience counter you have.\n{2}{R}{W}, Tap an untapped Rebel you control: Return this card from your graveyard to the battlefield tapped.',
  { manaCost: '{3}{R}{W}', power: '3', toughness: '4', colors: ['R', 'W'] },
);
const REBEL: CardDefinition = parsed(
  'SYNTHETIC Rebel Scout',
  'Creature — Rebel',
  'Vigilance',
  { manaCost: '{1}{W}', power: '1', toughness: '1', colors: ['W'] },
);
const FILLER = Array.from({ length: 10 }, () => 'Forest');

describe('the parsed abilities', () => {
  test('the card is valid; the activated ability works from the graveyard and taps a Rebel as a cost', () => {
    expect(validateCard(OTHARRI)).toEqual([]);
    const abilities = OTHARRI.faces[0]?.abilities ?? [];
    expect(abilities.find((a) => a.kind === 'activated')).toMatchObject({
      functionsIn: 'graveyard',
      cost: [
        { kind: 'mana' },
        { kind: 'tapPermanents', count: 1, filter: { subtypes: ['Rebel'] } },
      ],
      effect: { kind: 'moveToZone', to: 'battlefield', tapped: true },
    });
  });
});

describe('Otharri attacks (CR 122.1, 508.4, 608.2c)', () => {
  const attack = (experience: number) => {
    const g = scenario()
      .define(OTHARRI)
      .seat(0)
      .experience(experience)
      .battlefield(OTHARRI.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.playCombat({
      attack: [{ attacker: OTHARRI.name, target: { player: 1 } }],
      until: 'declareAttackers',
    });
    g.passAll();
    return g;
  };
  const rebels = (g: ReturnType<typeof attack>) =>
    g.find({ name: 'Rebel', zone: 'battlefield', seat: 0 });

  test('the first time: one experience counter, then one tapped and attacking 2/2 red Rebel', () => {
    const g = attack(0);
    expect(g.state.seats[0]?.experience).toBe(1);
    expect(rebels(g)).toHaveLength(1);
    const [token] = rebels(g);
    expect(token?.tapped).toBe(true);
    expect(token?.token).not.toBeNull();
    expect(g.state.combat?.attackers.length).toBe(2);
    g.expect.invariants();
  });

  test('with two counters already, the new counter makes three tokens: the count is read after it is given', () => {
    const g = attack(2);
    expect(g.state.seats[0]?.experience).toBe(3);
    expect(rebels(g)).toHaveLength(3);
    expect(g.state.combat?.attackers.length).toBe(4);
  });
});

describe('Otharri in the graveyard (CR 113.6b, 118.3)', () => {
  const start = (rebels: readonly string[], mana = 4) =>
    scenario()
      .define(OTHARRI)
      .define(REBEL)
      .seat(0)
      .graveyard(OTHARRI.name)
      .battlefield(
        ...rebels,
        ...Array.from({ length: mana }, (_, i) => (i % 2 === 0 ? 'Mountain' : 'Plains')),
      )
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('paying the mana and tapping an untapped Rebel returns it tapped; the Rebel stays tapped', () => {
    const g = start([REBEL.name], 5);
    g.act(0).activate(OTHARRI.name, { pay: true });
    g.passAll();
    const back = g.find({ name: OTHARRI.name, zone: 'battlefield', seat: 0 });
    expect(back).toHaveLength(1);
    expect(back[0]?.tapped).toBe(true);
    expect(g.find({ name: REBEL.name, zone: 'battlefield', seat: 0 })[0]?.tapped).toBe(true);
    g.expect.invariants();
  });

  test('with no untapped Rebel the ability cannot be activated', () => {
    const g = start([], 4);
    g.expect.illegal(0, { activate: OTHARRI.name });
  });
});
