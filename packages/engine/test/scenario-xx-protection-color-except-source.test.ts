// "Enchanted creature has protection from red. This effect doesn't remove this Aura." (Red Ward, Black Ward and the other Wards). SYNTHETIC Auras.
// Pins: CR 702.16a-d (protection from a color), CR 704.5m (an Aura attached to an illegal object goes to the graveyard: the exception keeps this one), CR 303.4d.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WARD = 'SYNTHETIC Red Ward Aura'; // A red Aura. Enchanted creature has protection from red. This effect doesn't remove this Aura.
const PLAIN_RED = 'SYNTHETIC Plain Red Aura';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const aura = (name: string, exceptSource: boolean | undefined, colors: 'R' | 'W' = 'R') =>
  singleFaceCard({
    name,
    manaCost: ['R'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: [colors],
    colorIdentity: [colors],
    oracleText: 'Enchant creature',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
      ...(exceptSource === undefined
        ? []
        : [
            {
              kind: 'static' as const,
              static: {
                kind: 'grantKeyword' as const,
                subject: { kind: 'attached' as const },
                keyword: {
                  kind: 'protection' as const,
                  from: 'color' as const,
                  colors: ['R' as const],
                  ...(exceptSource ? { exceptSource: true as const } : {}),
                },
              },
            },
          ]),
    ],
  });

const board = (exceptSource: boolean) =>
  scenario()
    .seat(0)
    .define(aura(WARD, exceptSource))
    .define(aura(PLAIN_RED, undefined))
    .hand(BOLT, PLAIN_RED)
    .library(...LIBRARY)
    .battlefield('Mountain', 'Mountain')
    .battlefield(BEARS)
    .battlefield(WARD, { attachedTo: BEARS })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();

describe('"This effect doesn\'t remove this Aura" on a protection from a named color', () => {
  test('the creature has protection from red: a red spell can not target it', () => {
    const g = board(true);
    expect(() => g.act(0).cast(BOLT, { targets: [BEARS], pay: true })).toThrow();
  });

  test('the red Aura stays attached, and another red Aura can not be put on the creature', () => {
    const g = board(true);
    g.passAll();
    g.expect.attached(WARD, BEARS);
    g.expect.zone(WARD, 'battlefield', { seat: 0 });
    expect(() => g.act(0).cast(PLAIN_RED, { targets: [BEARS], pay: true })).toThrow();
  });

  test('without the exception the red Aura falls off a creature protected from red (CR 704.5m)', () => {
    const g = board(false);
    g.passAll();
    g.expect.zone(WARD, 'graveyard', { seat: 0 });
  });
});
