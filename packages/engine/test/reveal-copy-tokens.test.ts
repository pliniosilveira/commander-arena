// "Each player reveals the top card of their library. For each creature card revealed this way, create a token that's a copy of that card, except it's 1/1, it's a Spirit in addition to
// its other types, and it has flying. If no creature cards were revealed this way, return ~ to its owner's hand." (deck support issue 178, Haunting Imitation; CR 701.20a, 608.2c, 707.9,
// 608.2n): the card is SYNTHETIC. `revealTopBranches` copies each creature card as it was revealed, and `ifNoMatch` runs when no branch matched for any player.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const IMITATION = singleFaceCard({
  name: 'SYNTHETIC Haunting Echo',
  manaCost: ['1', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  spell: {
    effect: {
      kind: 'revealTopBranches',
      player: { kind: 'eachPlayer' },
      branches: [
        {
          ifMatches: { types: ['creature'] },
          asController: true,
          onMatch: {
            kind: 'createToken',
            count: 1,
            token: {
              kind: 'copyOf',
              object: { kind: 'moved' },
              setPt: { power: 1, toughness: 1 },
              addSubtypes: ['Spirit'],
              abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
            },
          },
        },
      ],
      ifNoMatch: { kind: 'returnThisSpellToHand' },
    },
  },
});

function table(seats: 3 | 4, tops: readonly (string | undefined)[]): ScenarioGame {
  let b = scenario({ seats }).define(IMITATION);
  for (let seat = 0; seat < seats; seat += 1) {
    const top = tops[seat];
    b = b.seat(seat).library(...(top === undefined ? [] : [top]), ...Array(10).fill('Plains'));
    if (seat === 0) b = b.hand(IMITATION.name).battlefield('Island', { count: 2 });
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('reveal the top cards, copy each creature card, else return the spell', () => {
  test('the card is valid', () => expect(validateCard(IMITATION)).toEqual([]));

  test('makes a 1/1 flying Spirit copy for each creature card revealed, under the controller (3 seats)', () => {
    const g = table(3, ['Grizzly Bears', 'Giant Spider', 'Sol Ring']);
    g.act(0).cast(IMITATION.name, { pay: true });
    g.passAll();
    const bears = g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 0 });
    const spiders = g.find({ name: 'Giant Spider', zone: 'battlefield', seat: 0 });
    expect(bears).toHaveLength(1);
    expect(spiders).toHaveLength(1);
    const spirit = derive(g.state, bears[0] as never);
    expect(spirit.power).toBe(1);
    expect(spirit.toughness).toBe(1);
    expect(spirit.subtypes).toContain('Spirit');
    expect(spirit.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'flying')).toBe(
      true,
    );
    // The cards themselves stay on top of their libraries; the spell is in the graveyard.
    g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
    g.expect.zone(IMITATION.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("with no creature card revealed the spell returns to its owner's hand (4 seats)", () => {
    const g = table(4, ['Sol Ring', undefined, 'Plains', 'Sol Ring']);
    g.act(0).cast(IMITATION.name, { pay: true });
    g.passAll();
    g.expect.zone(IMITATION.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a single creature card is enough to keep the spell in the graveyard', () => {
    const g = table(3, [undefined, 'Giant Spider', 'Plains']);
    g.act(0).cast(IMITATION.name, { pay: true });
    g.passAll();
    g.expect.zone(IMITATION.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: 'Giant Spider', zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});
