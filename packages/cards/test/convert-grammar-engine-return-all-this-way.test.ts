// "Return all nonland permanents to their owners' hands. If you return four or more nontoken permanents you control this way, you may put a permanent card from your hand onto the battlefield."
// (deck support issue 178; CR 608.2c, 110.5, 111.7, 101.4): the lowering, and the engine running it with 3 seats. The card name is SYNTHETIC; the Oracle text is the real wording.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const flood = parsed(
  'SYNTHETIC Parsed Flood',
  'Sorcery',
  "Return all nonland permanents to their owners' hands. If you return four or more nontoken permanents you control this way, you may put a permanent card from your hand onto the battlefield.",
  { manaCost: '{3}{U}', colors: ['U'] },
);

describe('the lowering', () => {
  test('is a mass return and a count of the nontoken permanents of the controller', () => {
    expect(flood.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'moveToZone', to: 'hand', objects: { kind: 'each' } },
        {
          kind: 'conditional',
          condition: { kind: 'thisWayAtLeast', what: 'returnedToHandOwnNontoken', count: 4 },
          effect: { kind: 'moveToZone', to: 'battlefield' },
        },
      ],
    });
  });
});

const build = (mine: number) => {
  const b = scenario({ seats: 3 })
    .define(flood)
    .seat(0)
    .hand(flood.name)
    .battlefield('Island', { count: 4 });
  b.battlefield('Sol Ring', { count: mine });
  return b
    .seat(1)
    .battlefield('Sol Ring', { count: 2 })
    .seat(2)
    .battlefield('Sol Ring', { count: 2 })
    .at('precombatMain', { active: 0 })
    .build();
};

describe('playing it with 3 seats', () => {
  test('returns every nonland permanent of every player', () => {
    const g = build(1);
    g.act(0).cast(flood.name, { pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Sol Ring', 'hand', { seat: 1, count: 2 });
    g.expect.zone('Sol Ring', 'hand', { seat: 2, count: 2 });
    g.expect.zone('Island', 'battlefield', { seat: 0, count: 4 });
  });

  test('with three of your own, the opponents permanents do not make the fourth: no choice is offered', () => {
    const g = build(3);
    g.act(0).cast(flood.name, { pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.zone('Sol Ring', 'battlefield', { count: 0 });
  });

  test('with four of your own, you may put a permanent card from your hand onto the battlefield', () => {
    const g = build(4);
    g.act(0).cast(flood.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Sol Ring', seat: 0, zone: 'hand', nth: 0 });
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone('Sol Ring', 'hand', { seat: 0, count: 3 });
  });
});
