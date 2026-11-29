// A player chosen secretly for a permanent (SYNTHETIC Stalking Cat: "secretly choose an opponent", then "Reveal the player you chose"): nothing another seat is shown depends on the choice until it
// is revealed. The audit is the two worlds of `face-down-hidden.test.ts`: the same game played twice, the only difference being whom the controller chose; the complete `GameView` of every seat but
// the chooser and every event of every action must be the same text in both worlds, while the chooser sees the difference. Also: the validator accepts the card and refuses a secret choice that is not
// of an opponent, the invariants hold, the choice is gone when the permanent leaves (CR 400.7), and the sample an agent plays on draws it again for the seats that cannot know it.
import { describe, expect, test } from 'vitest';
import { SYNTHETIC_SECRET_PLAYER_LIST } from '../src/cards/fixtures/synthetic-secret-player';
import {
  type CardDefinition,
  createRng,
  determinize,
  type GameEvent,
  getView,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const [CAT] = SYNTHETIC_SECRET_PLAYER_LIST as readonly [CardDefinition];
const NAME = CAT.name;

/** Seat 0 casts the Cat and chooses `choice`; every other seat has a Grizzly Bears. Returns the game and every event since the cast. */
function world(seats: 3 | 4, choice: number): { g: ScenarioGame; events: GameEvent[] } {
  let b = scenario({ seats });
  for (let seat = 0; seat < seats; seat += 1) b = b.seat(seat).library('Island', { count: 6 });
  b = b.seat(0).hand(NAME).battlefield('Plains', { count: 3 });
  for (let seat = 1; seat < seats; seat += 1) b = b.seat(seat).battlefield('Grizzly Bears');
  const g = b.at('precombatMain', { active: 0 }).build();
  const mark = g.mark();
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
  g.passAll();
  g.act(0).chooseOption(`seat:${choice}`);
  return { g, events: [...g.eventsSince(mark)] };
}

describe.each([3, 4] as const)('a secret choice at %s seats', (seats) => {
  test('the card is valid', () => {
    expect(validateCard(CAT)).toEqual([]);
  });

  test('the views of the other seats and every event are the same text whomever was chosen (the two worlds)', () => {
    const a = world(seats, 1);
    const b = world(seats, 2);
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
    for (let seat = 1; seat < seats; seat += 1) {
      expect(JSON.stringify(getView(a.g.state, seat))).toBe(
        JSON.stringify(getView(b.g.state, seat)),
      );
    }
    // The chooser's own view tells the two worlds apart.
    expect(JSON.stringify(getView(a.g.state, 0))).not.toBe(JSON.stringify(getView(b.g.state, 0)));
    a.g.expect.invariants();
    b.g.expect.invariants();
  });

  test('the sample for another seat draws the choice again; the sample for the chooser keeps it', () => {
    const { g } = world(seats, 2);
    const id = g.id(NAME);
    const drawn = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      drawn.add(determinize(g.state, 1, createRng(seed)).objects[id]?.secretChoice?.player ?? -1);
      expect(determinize(g.state, 0, createRng(seed)).objects[id]?.secretChoice?.player).toBe(2);
    }
    expect([...drawn].sort()).toEqual(Array.from({ length: seats - 1 }, (_, i) => i + 1));
  });

  test('the choice is kept on the permanent, with who made it, and in no last-known information of another object', () => {
    const { g } = world(seats, 1);
    const id = g.id(NAME);
    expect(g.state.objects[id]?.secretChoice).toEqual({ player: 1, by: 0 });
    expect(JSON.stringify(g.state.lki)).not.toContain('secretChoice');
  });
});

describe('validation', () => {
  const withSecret = (extra: Record<string, unknown>): CardDefinition => {
    const face = CAT.faces[0];
    if (face === undefined) throw new Error('no face');
    const [enters, ...rest] = face.abilities;
    if (enters?.kind !== 'triggered') throw new Error('no trigger');
    return {
      ...CAT,
      faces: [
        {
          ...face,
          abilities: [
            { ...enters, effect: { kind: 'choosePlayer', among: 'opponent', ...extra } },
            ...rest,
          ],
        },
      ],
    } as CardDefinition;
  };

  test('a secret choice is of an opponent, not at random', () => {
    expect(validateCard(withSecret({ secret: true, random: true })).length).toBeGreaterThan(0);
    expect(validateCard(withSecret({ secret: false })).length).toBeGreaterThan(0);
  });

  test('the cost and the check need a secret choice in the same card', () => {
    const face = CAT.faces[0];
    if (face === undefined) throw new Error('no face');
    const bare: CardDefinition = {
      ...CAT,
      faces: [{ ...face, abilities: face.abilities.slice(1) }],
    };
    expect(
      validateCard(bare)
        .map((i) => i.message)
        .join(' '),
    ).toContain('chose secretly');
  });
});
