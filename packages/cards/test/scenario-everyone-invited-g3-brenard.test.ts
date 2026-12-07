// Everyone's Invited deck (issue 142), group G3: the token copy of Brenard, Ginger Sculptor: "Whenever another nontoken creature you control dies, you may exile it. If you do, create a
// token that's a copy of that creature, except it's a 1/1 Food Golem artifact creature in addition to its other types and it has "{2}, {T}, Sacrifice this token: You gain 3 life."".
// SYNTHETIC shell: the real second line of the card (its first line, a static ability, belongs to another group) on a card that says SYNTHETIC. Played with the scenario DSL (3 seats).
// Pins: CR 707.2 and 608.2h (the token has the copiable values of the creature as it last was on the battlefield: no counters), CR 707.9b (the 1/1 and the types in addition to its
// other types are copiable values), CR 707.9d (a characteristic-defining power and toughness is not copied), CR 707.9a (the quoted ability is one more ability of the token),
// CR 111.4 (a token), CR 603.6c ("if you do": the card must be exiled).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Whenever another nontoken creature you control dies, you may exile it. If you do, create a token that\'s a copy of that creature, except it\'s a 1/1 Food Golem artifact creature in addition to its other types and it has "{2}, {T}, Sacrifice this token: You gain 3 life."';
const BRENARD = parsed('SYNTHETIC Sculptor', 'Legendary Creature — Human Artificer', TEXT, {
  manaCost: '{1}{G}{W}{U}',
  power: '3',
  toughness: '3',
});
const ELEMENTAL = parsed(
  'SYNTHETIC Land Elemental',
  'Creature — Elemental',
  "~'s power and toughness are each equal to the number of lands you control.",
  { manaCost: '{2}{G}', power: '*', toughness: '*' },
);
const BEARS = 'Grizzly Bears';
const MURDER = 'Murder';
const ISLANDS = Array.from({ length: 10 }, () => 'Island');
const SWAMPS = Array.from({ length: 8 }, () => 'Swamp');

type Builder = ReturnType<typeof scenario>;
const game = (setup: (b: Builder) => void) => {
  const b = scenario({ seats: 3 });
  b.define(BRENARD).define(ELEMENTAL);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...ISLANDS);
  b.seat(0)
    .battlefield(BRENARD.name, ...SWAMPS)
    .hand(MURDER, MURDER);
  setup(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};
type Game = ReturnType<typeof game>;
const tokens = (g: Game) =>
  g.state.battlefield.flatMap((id) => {
    const obj = g.state.objects[id];
    return obj !== undefined && obj.token !== null ? [obj] : [];
  });
const theToken = (g: Game) => {
  const [token, ...more] = tokens(g);
  if (token === undefined || more.length > 0) throw new Error(`${tokens(g).length} tokens`);
  return token;
};
const kill = (g: Game, creature: string) => {
  g.act(0).cast(`${MURDER}[0]`, { targets: [creature], pay: true });
  g.passAll();
};

describe('the text is read', () => {
  test('a copy with a power and toughness, creature types and card types in addition, and an ability', () => {
    expect(validateCard(BRENARD)).toEqual([]);
    expect(BRENARD.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'may' },
            {
              kind: 'conditional',
              effect: {
                kind: 'createToken',
                token: {
                  kind: 'copyOf',
                  object: { kind: 'triggerSubject' },
                  setPt: { power: 1, toughness: 1 },
                  addSubtypes: ['Food', 'Golem'],
                  addTypes: ['artifact', 'creature'],
                  abilities: [{ kind: 'activated' }],
                },
              },
            },
          ],
        },
      },
    ]);
  });

  test.each([
    'Whenever another nontoken creature you control dies, create a token that\'s a copy of that creature, except it\'s a 1/1 Food Golem artifact creature in addition to its other types and it has "{2}, {T}, Sacrifice this token: You gain 3 life"',
    'Whenever another nontoken creature you control dies, create a token that\'s a copy of that creature, except it\'s a 1/1 Food Golem artifact creature and it has "{2}, {T}, Sacrifice this token: You gain 3 life."',
    'Whenever another nontoken creature you control dies, create a token that\'s a copy of that creature, except it\'s a 1/1 black Food Golem artifact creature in addition to its other types and it has "{2}, {T}, Sacrifice this token: You gain 3 life."',
  ])('is not read: %s', (text) => {
    const card = importCard(
      syntheticCard({
        name: 'SYNTHETIC Not Read',
        typeLine: 'Creature — Human',
        oracleText: text,
        power: '1',
        toughness: '1',
      }),
      undefined,
      NO_OVERRIDES,
    );
    expect(card.support.status).toBe('unsupported');
  });
});

describe('the token', () => {
  test('accepting exiles the card and makes a 1/1 Food Golem artifact creature copy', () => {
    const g = game((b) => b.seat(0).battlefield(BEARS));
    kill(g, BEARS);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone(BEARS, 'exile');
    const token = theToken(g);
    expect(token.controller).toBe(0);
    g.expect.pt(token.id, 1, 1);
    g.expect.derived(token.id, {
      types: ['artifact', 'creature'],
      subtypes: ['Bear', 'Food', 'Golem'],
      colors: ['G'],
    });
    g.expect.invariants();
  });

  test('declining leaves the card in the graveyard and makes no token', () => {
    const g = game((b) => b.seat(0).battlefield(BEARS));
    kill(g, BEARS);
    g.act(0).decline();
    g.expect.zone(BEARS, 'graveyard');
    expect(tokens(g)).toHaveLength(0);
  });

  test('counters are not copied', () => {
    const g = game((b) => b.seat(0).battlefield(BEARS, { counters: { '+1/+1': 3 } }));
    kill(g, BEARS);
    g.act(0).accept();
    const token = theToken(g);
    g.expect.pt(token.id, 1, 1);
    g.expect.counters(token.id, {});
  });

  test('a characteristic-defining power and toughness is not copied', () => {
    const g = game((b) => b.seat(0).battlefield(ELEMENTAL.name));
    kill(g, ELEMENTAL.name);
    g.act(0).accept();
    const token = theToken(g);
    g.expect.pt(token.id, 1, 1);
    g.expect.derived(token.id, { subtypes: ['Elemental', 'Food', 'Golem'] });
  });

  test('a creature of another player that dies makes no token', () => {
    const g = game((b) => b.seat(1).battlefield(BEARS));
    kill(g, BEARS);
    expect(tokens(g)).toHaveLength(0);
  });

  test('{2}, {T}, sacrifice it: its controller gains 3 life', () => {
    const g = game((b) => b.seat(0).battlefield(BEARS));
    kill(g, BEARS);
    g.act(0).accept();
    const token = theToken(g);
    // The token came this turn: it can use its {T} ability on a turn of its controller after this one.
    g.advanceTo('precombatMain', { turn: 6 });
    const life = g.state.seats[0]?.life ?? 0;
    g.act(0).activate(token.id).pay();
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(life + 3);
    expect(g.state.objects[token.id]?.zone).not.toBe('battlefield');
  });
});
