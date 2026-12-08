// "Look at the top six cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom ..." and "Look at the top five
// cards ... You may put a non-Human creature card from among them onto the battlefield. Put the rest on the bottom ...": the take filter reads a supertype and a subtype the card does not have.
// Pins: CR 205.4 (Supertypes), CR 205.3d (Subtypes), CR 401.4 (the rest go to the bottom in a random order), CR 701.20a (revealing).
// Cards: SYNTHETIC creatures defined in this file, the real Plains.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LEGEND_SEEKER = 'SYNTHETIC Legend Seeker';
const HUMAN_SEEKER = 'SYNTHETIC Non-Human Seeker';
const LEGEND = 'SYNTHETIC Legendary Elf';
const PLAIN_ELF = 'SYNTHETIC Plain Elf';
const HUMAN = 'SYNTHETIC Human Soldier';
const ELF = 'SYNTHETIC Wood Elf';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const creature = (name: string, subtypes: string[], supertypes: string[] = []) =>
  singleFaceCard({
    name,
    manaCost: ['G'],
    supertypes: supertypes as never,
    types: ['creature'],
    subtypes,
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });

const seeker = (name: string, effect: Record<string, unknown>) =>
  singleFaceCard({
    name,
    manaCost: ['2', 'G'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'Whenever ~ attacks, ...',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: effect as never,
      },
    ],
  });

const legendSeeker = seeker(LEGEND_SEEKER, {
  kind: 'lookAtTop',
  count: 6,
  take: { filter: { types: ['creature'], supertypes: ['legendary'] }, max: 1, to: 'hand' },
  rest: 'bottomRandom',
});

const humanSeeker = seeker(HUMAN_SEEKER, {
  kind: 'lookAtTop',
  count: 5,
  take: {
    filter: { types: ['creature'], notSubtypes: ['Human'] },
    max: 1,
    to: 'battlefield',
  },
  rest: 'bottomRandom',
});

const attack = (host: string, top: readonly string[]) => {
  const g = scenario()
    .seat(0)
    .define(legendSeeker)
    .define(humanSeeker)
    .define(creature(LEGEND, ['Elf'], ['legendary']))
    .define(creature(PLAIN_ELF, ['Elf']))
    .define(creature(HUMAN, ['Human', 'Soldier']))
    .define(creature(ELF, ['Elf']))
    .library(...top, ...LIBRARY)
    .battlefield(host)
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: host, target: { player: 1 } }]);
  g.passAll();
  return g;
};

describe('a take filter with a supertype (CR 205.4)', () => {
  test('only a legendary creature card among the cards looked at may be taken', () => {
    const g = attack(LEGEND_SEEKER, [PLAIN_ELF, LEGEND, 'Plains']);
    g.act(0).chooseCards(LEGEND);
    g.expect.zone(LEGEND, 'hand', { seat: 0 });
    g.expect.zone(PLAIN_ELF, 'library', { seat: 0 });
  });

  test('a creature card that is not legendary is not offered', () => {
    const g = attack(LEGEND_SEEKER, [PLAIN_ELF, 'Plains']);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(PLAIN_ELF, 'library', { seat: 0 });
  });
});

describe('a take filter with a subtype the card does not have (CR 205.3d)', () => {
  test('a non-Human creature card may be put onto the battlefield, a Human one may not', () => {
    const g = attack(HUMAN_SEEKER, [HUMAN, ELF, 'Plains']);
    g.act(0).chooseCards(ELF);
    g.expect.zone(ELF, 'battlefield', { seat: 0 });
    g.expect.zone(HUMAN, 'library', { seat: 0 });
  });

  test('with only Human creature cards among them nothing may be taken', () => {
    const g = attack(HUMAN_SEEKER, [HUMAN, 'Plains']);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(HUMAN, 'library', { seat: 0 });
  });
});
