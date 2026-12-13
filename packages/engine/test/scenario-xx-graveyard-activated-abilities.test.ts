// "As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard." (Trazyn the Infinite shape): `grantActivatedAbilitiesOfLinkedExile`
// with `yourGraveyard`. Pins: CR 613.1f (layer 6: abilities are added), CR 404.1 (a graveyard is its owner's), CR 109.5 (your), CR 113.6 (a static ability works on the battlefield).
// Cards are SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, getLegalActions, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const GALLERY = 'SYNTHETIC Gallery Host';
const host = singleFace({
  name: GALLERY,
  manaCost: ['2', 'B'],
  types: ['creature'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC: has all activated abilities of all artifact cards in your graveyard.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantActivatedAbilitiesOfLinkedExile',
        subject: { kind: 'this' },
        from: { types: ['artifact'] },
        yourGraveyard: true,
      },
    } as Ability,
  ],
});

const RELIC = 'SYNTHETIC Pump Relic';
const relic = singleFace({
  name: RELIC,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: {1}: You gain 1 life.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }],
      effect: { kind: 'gainLife', amount: 1, player: { kind: 'you' } },
    } as unknown as Ability,
  ],
});

const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const table = (configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
  configure(
    scenario({ seats: 3 })
      .define(host)
      .define(relic)
      .seat(0)
      .library(...FILLER),
  )
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const activated = (g: ScenarioGame) =>
  derive(g.state, g.object({ name: GALLERY, zone: 'battlefield', seat: 0 })).abilities.filter(
    (a) => a.kind === 'activated',
  ).length;

test('the cards are valid', () => {
  expect(validateCard(host)).toEqual([]);
  expect(validateCard(relic)).toEqual([]);
});

describe('the permanent has the activated abilities of the artifact cards in your graveyard', () => {
  test('an artifact card in your graveyard gives its ability, and it can be activated', () => {
    const g = table((b) => b.battlefield(GALLERY, 'Swamp').graveyard(RELIC));
    expect(activated(g)).toBe(1);
    const offered = getLegalActions(g.state, 0).filter((a) => a.kind === 'activate');
    expect(offered.length).toBeGreaterThan(0);
    g.expect.invariants();
  });

  test('with no artifact card in the graveyard there is no ability', () => {
    const g = table((b) => b.battlefield(GALLERY));
    expect(activated(g)).toBe(0);
  });

  test('a graveyard of an opponent and a card that is not an artifact give nothing (3 seats)', () => {
    const g = table((b) =>
      b.battlefield(GALLERY).graveyard(BEARS).seat(1).graveyard(RELIC).seat(2).graveyard(RELIC),
    );
    expect(activated(g)).toBe(0);
  });

  test('two artifact cards give both abilities', () => {
    const g = table((b) => b.battlefield(GALLERY).graveyard(RELIC, RELIC));
    expect(activated(g)).toBe(2);
  });
});
