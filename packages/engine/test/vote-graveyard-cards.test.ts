// "Starting with you, each player votes for a creature card in your graveyard. Return each card with the most votes or tied for most votes to your hand." (deck support issue 178,
// Custodi Squire): a `voteFor` whose choices are the cards of a graveyard, and `mostVotedObjects` read for them. Pins: CR 701.38a (each player votes, in turn order from the
// controller), 701.38b (the choices are objects, not targeted), 404.1 (a graveyard), 400.7 (a card is a new object when it moves), 608.2c. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const RECALL = singleFace({
  name: 'SYNTHETIC Grave Vote',
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'voteFor',
          choices: {
            kind: 'objects',
            filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
          },
          startingWith: 'you',
        },
        { kind: 'moveToZone', objects: { kind: 'mostVotedObjects' }, to: 'hand' },
      ],
    },
  },
});

const bear = (name: string) =>
  singleFace({
    name,
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: a vanilla body.',
  });
const BEAR_A = bear('SYNTHETIC Bear A');
const BEAR_B = bear('SYNTHETIC Bear B');
const THEIRS = bear('SYNTHETIC Their Bear');

function table(seats: 2 | 3 | 4): ScenarioGame {
  let b = scenario({ seats }).define(RECALL).define(BEAR_A).define(BEAR_B).define(THEIRS);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...FILLER);
    if (seat === 0) {
      b = b.hand(RECALL.name).battlefield('Plains').graveyard(BEAR_A.name, BEAR_B.name, 'Island');
    }
    if (seat === 1) b = b.graveyard(THEIRS.name);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

function optionOf(g: ScenarioGame, name: string): string {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error('no vote pending');
  const c = d.vote?.choices?.find((x) => x.kind === 'object' && x.name === name);
  if (c?.kind !== 'object') throw new Error(`no choice for ${name}`);
  return `object:${c.object}`;
}

const vote = (g: ScenarioGame, seat: 0 | 1 | 2 | 3, name: string) =>
  g.act(seat).chooseOption(optionOf(g, name));

describe('the card is valid', () => {
  test('validateCard', () => expect(validateCard(RECALL)).toEqual([]));
});

describe('a vote for cards of a graveyard', () => {
  test('offers only the creature cards of your graveyard, not a land, nor the cards of another graveyard', () => {
    const g = table(3);
    g.act(0).cast(RECALL.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('no vote pending');
    const names = (d.vote?.choices ?? []).flatMap((c) => (c.kind === 'object' ? [c.name] : []));
    expect(names.sort()).toEqual([BEAR_A.name, BEAR_B.name]);
  });

  test('the card with the most votes goes to your hand (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(RECALL.name, { pay: true });
    g.passAll();
    vote(g, 0, BEAR_A.name);
    vote(g, 1, BEAR_B.name);
    vote(g, 2, BEAR_A.name);
    g.expect.zone(BEAR_A.name, 'hand', { seat: 0 });
    g.expect.zone(BEAR_B.name, 'graveyard', { seat: 0 });
    g.expect.zone(THEIRS.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('every card tied for the most votes goes to your hand (4 seats)', () => {
    const g = table(4);
    g.act(0).cast(RECALL.name, { pay: true });
    g.passAll();
    vote(g, 0, BEAR_A.name);
    vote(g, 1, BEAR_B.name);
    vote(g, 2, BEAR_A.name);
    vote(g, 3, BEAR_B.name);
    g.expect.zone(BEAR_A.name, 'hand', { seat: 0 });
    g.expect.zone(BEAR_B.name, 'hand', { seat: 0 });
  });
});
