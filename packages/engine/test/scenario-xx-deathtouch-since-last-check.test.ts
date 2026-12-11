// Deathtouch destroys a creature only for damage dealt since state-based actions were last checked. Pins: CR 704.5h (a creature with toughness
// above 0 that was dealt damage by a source with deathtouch since the last check is destroyed), CR 702.2b (Deathtouch: any damage from it is
// enough), CR 702.12b (Indestructible: such a permanent is not destroyed by lethal or deathtouch damage). An indestructible creature that survived
// deathtouch damage does not die later in the turn when it loses indestructible. The cards are SYNTHETIC, defined here.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

/** SYNTHETIC: "Deathtouch. {T}: This creature deals 1 damage to any target." */
const STINGER = singleFaceCard({
  name: 'SYNTHETIC Deathtouch Pinger',
  manaCost: ['1', 'B'],
  types: ['creature'],
  subtypes: ['Snake'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 1,
  oracleText: 'Deathtouch\n{T}: This creature deals 1 damage to any target.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'deathtouch' } },
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
      effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
    },
  ],
});

/** SYNTHETIC: "Other creatures you control have indestructible." */
const GUARDIAN = singleFaceCard({
  name: 'SYNTHETIC Indestructible Lord 1/1',
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Cleric'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  oracleText: 'Other creatures you control have indestructible.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you', other: true },
        },
        keyword: { kind: 'indestructible' },
      },
    },
  ],
});

describe('CR 704.5h: deathtouch damage counts only until the next check', () => {
  test('a creature that survived deathtouch damage while indestructible does not die when it loses indestructible later that turn', () => {
    const g = scenario()
      .define(STINGER)
      .define(GUARDIAN)
      .seat(0)
      .battlefield(STINGER.name, 'Mountain')
      .hand('Lightning Bolt')
      .seat(1)
      .battlefield(GUARDIAN.name, 'Giant Spider')
      .build();
    g.act(0).activate(STINGER.name, { targets: ['Giant Spider'] });
    g.passAll();
    // Indestructible: the state-based actions checked after the damage destroy nothing.
    g.expect.zone('Giant Spider', 'battlefield');
    g.expect.damage('Giant Spider', 1);
    // The lord dies; the Spider is no longer indestructible, but it was dealt no deathtouch damage since the last check.
    g.act(0).cast('Lightning Bolt', { targets: [GUARDIAN.name], pay: true });
    g.passAll();
    g.expect.zone(GUARDIAN.name, 'graveyard', { seat: 1 });
    g.expect.zone('Giant Spider', 'battlefield');
    g.expect.damage('Giant Spider', 1);
  });

  test('deathtouch damage dealt while the creature is not indestructible still destroys it', () => {
    const g = scenario()
      .define(STINGER)
      .seat(0)
      .battlefield(STINGER.name)
      .seat(1)
      .battlefield('Giant Spider')
      .build();
    g.act(0).activate(STINGER.name, { targets: ['Giant Spider'] });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
  });
});
