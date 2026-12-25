// A token whose own characteristic-defining ability is "This creature's power and toughness are each equal to the number of experience counters you have." (CR 111.4, 122.1,
// 604.3, 613.4a). The counters are the token's controller's; they change its size as they change. The cards are SYNTHETIC.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const MAKE = singleFaceCard({
  name: 'SYNTHETIC Call Spirit',
  manaCost: ['0'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  spell: {
    effect: {
      kind: 'createToken',
      count: 1,
      token: {
        kind: 'custom',
        definition: {
          name: 'Spirit',
          manaCost: null,
          supertypes: [],
          loyalty: null,
          defense: null,
          types: ['enchantment', 'creature'],
          subtypes: ['Spirit'],
          colors: ['W', 'B'],
          power: '*',
          toughness: '*',
          oracleText:
            "This creature's power and toughness are each equal to the number of experience counters you have.",
          abilities: [
            {
              kind: 'static',
              static: {
                kind: 'characteristicPt',
                power: { kind: 'experienceCounters' },
                toughness: { kind: 'experienceCounters' },
              },
            },
          ],
        },
      },
    },
  },
});

const MORE = singleFaceCard({
  name: 'SYNTHETIC More Experience',
  manaCost: ['0'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  spell: { effect: { kind: 'gainExperience', player: { kind: 'you' }, amount: 2 } },
});

describe("the token's power and toughness follow its controller's experience counters", () => {
  test('a 1/1 with one counter, 3/3 after two more; the opponents do not count', () => {
    const g = scenario({ seats: 3 })
      .define(MAKE)
      .define(MORE)
      .seat(0)
      .experience(1)
      .library(...LIBRARY)
      .hand(MAKE.name, MORE.name)
      .seat(1)
      .experience(7)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MAKE.name, { pay: true });
    g.passAll();
    g.expect.pt('Spirit', 1, 1);
    g.act(0).cast(MORE.name, { pay: true });
    g.passAll();
    g.expect.pt('Spirit', 3, 3);
    g.expect.invariants();
  });

  test('with no experience counters it is a 0/0 and dies', () => {
    const g = scenario({ seats: 3 })
      .define(MAKE)
      .seat(0)
      .library(...LIBRARY)
      .hand(MAKE.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MAKE.name, { pay: true });
    g.passAll();
    g.expect.noObject('Spirit', { zone: 'battlefield' });
  });
});
