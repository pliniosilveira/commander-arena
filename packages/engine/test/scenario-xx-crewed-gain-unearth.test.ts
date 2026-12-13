// Ghost Ark: "Whenever this Vehicle becomes crewed, each artifact creature card in your graveyard gains unearth {3} until end of turn."
// Pins: CR 702.122e (a Vehicle becomes crewed when a crew ability of it resolves), CR 702.84a (Unearth), CR 611.2c (the cards are fixed as the effect resolves). The cards are SYNTHETIC.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const ARK = singleFace({
  name: 'SYNTHETIC Ark',
  manaCost: ['2'],
  types: ['artifact'],
  subtypes: ['Vehicle'],
  colors: [],
  colorIdentity: [],
  power: 3,
  toughness: 3,
  oracleText:
    'SYNTHETIC: whenever this becomes crewed, artifact creature cards in your graveyard gain unearth {3}.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'crew', power: 1 } },
    {
      kind: 'triggered',
      trigger: { kind: 'becomesCrewed', what: { kind: 'this' } },
      effect: {
        kind: 'gainUnearth',
        what: { types: ['artifact', 'creature'] },
        cost: [{ kind: 'mana', symbols: ['3'] }],
        duration: 'untilEndOfTurn',
      },
    },
  ],
});
const BODY = singleFace({
  name: 'SYNTHETIC Dead Golem',
  manaCost: ['2'],
  types: ['artifact', 'creature'],
  colors: [],
  colorIdentity: [],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC vanilla',
  abilities: [],
});

function game(seats: 2 | 3) {
  let b = scenario({ seats })
    .define(ARK)
    .define(BODY)
    .seat(0)
    .battlefield(ARK.name)
    .battlefield('Grizzly Bears')
    .graveyard(BODY.name)
    .pool('CCC');
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('a crewed Vehicle gives artifact creature cards unearth until end of turn', () => {
  test.each([2, 3] as const)('the card in the graveyard can be unearthed (%i seats)', (seats) => {
    const g = game(seats);
    g.act(0).activate(ARK.name, { pay: true });
    g.passAll();
    g.act(0).activate(BODY.name, { pay: true });
    g.passAll();
    g.expect.zone(BODY.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('without crewing the card has no unearth', () => {
    const g = game(2);
    let threw = false;
    try {
      g.act(0).activate(BODY.name, { pay: true });
    } catch {
      threw = true;
    }
    if (!threw) throw new Error('the card had unearth without the Vehicle being crewed');
  });
});
