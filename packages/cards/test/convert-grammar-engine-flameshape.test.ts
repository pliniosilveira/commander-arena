// Flameshape (Gandalf, Goblins' Bane // Flameshape, Judith deck, issue 948): "Look at the top two cards of your library and exile them face down. For as long as they remain exiled,
// you may play them if you control a Wizard." The Oracle text of the adventure half goes through the grammar (a card named SYNTHETIC, the wording is that of the real card) and is played
// through applyAction at tables of three and four: the cards are exiled face down and looked at by their controller, and may be cast or played only while the player controls a Wizard
// (CR 601.2, 305.1, 611.2b, 406.3: the condition is read each time, so a Wizard that dies takes the permission with it and a Wizard that arrives gives it back).
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'Look at the top two cards of your library and exile them face down. For as long as they remain exiled, you may play them if you control a Wizard.';
const FLAMESHAPE = parsed('SYNTHETIC Flameshape', 'Sorcery', TEXT, {
  manaCost: '{1}{R}',
  colors: ['R'],
});
const NAME = FLAMESHAPE.faces[0]?.name ?? '';
const WIZARD = 'SYNTHETIC Echo Lecturer'; // an engine fixture: a Wizard creature
const BOLT = 'Lightning Bolt';

describe('the lines read as the engine nodes', () => {
  test('the two sentences are the exile face down and the conditional permission', () => {
    expect(readAll(TEXT, 'sorcery').spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'exileTop', count: 2, faceDown: true, lookAt: true },
        {
          kind: 'mayPlay',
          objects: { kind: 'moved' },
          lasts: 'whileExiled',
          lookAt: true,
          onlyIf: {
            kind: 'controlsAtLeast',
            filter: { subtypes: ['Wizard'] },
            count: 1,
          },
        },
      ],
    });
  });

  test('another condition or another cost of the permission is not read', () => {
    expect(
      dropped(
        'Look at the top two cards of your library and exile them face down. For as long as they remain exiled, you may cast them if you control a Wizard.',
        'sorcery',
      ),
    ).toBeDefined();
  });
});

const table = (seats: 3 | 4, wizard: boolean | 'inHand') => {
  let b = scenario({ seats })
    .define(FLAMESHAPE)
    .seat(0)
    .hand(NAME)
    .library(BOLT, 'Mountain', 'Island', 'Island')
    .battlefield(
      'Mountain',
      'Mountain',
      'Mountain',
      'Mountain',
      'Mountain',
      'Mountain',
      'Mountain',
      'Island',
      'Island',
    );
  if (wizard === true) b = b.battlefield(WIZARD);
  if (wizard === 'inHand') b = b.hand(WIZARD);
  b = b.seat(1);
  if (seats >= 3) b = b.seat(2);
  if (seats === 4) b = b.seat(3);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
  return g;
};

const castOptions = (g: ReturnType<typeof table>) =>
  getLegalActions(g.state, 0).filter(
    (a) =>
      a.kind === 'castSpell' && a.object === g.find({ name: BOLT, zone: 'exile', seat: 0 })[0]?.id,
  );

describe.each([3, 4] as const)('played at a table of %i seats', (seats) => {
  test('the top two cards are exiled face down and looked at by their controller', () => {
    const g = table(seats, true);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Mountain', 'exile', { seat: 0 });
    expect(g.find({ name: BOLT, zone: 'exile', seat: 0 })[0]?.exiledFaceDown).toBe(true);
    expect(g.find({ name: BOLT, zone: 'exile', seat: 0 })[0]?.lookers).toContain(0);
  });

  test('with a Wizard the exiled spell can be cast', () => {
    const g = table(seats, true);
    expect(castOptions(g).length).toBeGreaterThan(0);
  });

  test('without a Wizard it cannot, and only the controller of the card is asked', () => {
    const g = table(seats, false);
    expect(castOptions(g)).toEqual([]);
    const exiled = g.find({ name: BOLT, zone: 'exile', seat: 0 })[0]?.id;
    for (const seat of [1, 2] as const) {
      expect(
        getLegalActions(g.state, seat).filter((a) => a.kind === 'castSpell' && a.object === exiled),
      ).toEqual([]);
    }
  });

  test('the permission is read each time: a Wizard that arrives later gives it', () => {
    const g = table(seats, 'inHand');
    expect(castOptions(g)).toEqual([]);
    g.act(0).cast(WIZARD, { pay: true });
    g.passAll();
    expect(castOptions(g).length).toBeGreaterThan(0);
  });

  test('a land among the cards is played as a land while the Wizard is there', () => {
    const g = table(seats, true);
    const land = g.find({ name: 'Mountain', zone: 'exile', seat: 0 })[0]?.id;
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'playLand' && a.object === land),
    ).toHaveLength(1);
  });
});
