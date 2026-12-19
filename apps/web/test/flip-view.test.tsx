/**
 * A flipped permanent of a flip card in the web app (CR 710 Flip Cards, CR 110.5): the whole card picture is drawn turned so the bottom half reads upright, and the art crop, the shared
 * middle picture, is not; the preview names the half that is up and says "Flipped"; the log names the permanent by the half that is up and says it flipped; and what the printed half is
 * (its type line, its `*` power and toughness) is read from the half that is up, not from the top half. Cards are SYNTHETIC, defined here, from a real engine state built with the scenario DSL.
 */
import {
  type CardDefinition,
  type CardFace,
  type GameEvent,
  type GameState,
  getView,
  type ObjectView,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { definedPtNotes } from '../src/game/defined-pt';
import { describeEvent } from '../src/game/describe';
import { typeChangeNotes } from '../src/game/type-changes';
import { Art, artOf } from '../src/ui/board/art';
import { faceFacts, faceRole } from '../src/ui/decisions/layouts';

const face = (input: Partial<CardFace> & Pick<CardFace, 'name' | 'types'>): CardFace => ({
  manaCost: null,
  supertypes: [],
  subtypes: [],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
  spell: null,
  ...input,
});

const TOP = 'SYNTHETIC Garden Monk';
const BOTTOM = 'SYNTHETIC Weaver Prime';
// The bottom half is legendary and its power and toughness are the number of lands its controller controls ("*").
const MONK: CardDefinition = {
  oracleId: null,
  name: `${TOP} // ${BOTTOM}`,
  layout: 'flip',
  colorIdentity: ['G'],
  support: 'supported',
  faces: [
    face({
      name: TOP,
      manaCost: ['1', 'G'],
      types: ['creature'],
      subtypes: ['Human', 'Monk'],
      colors: ['G'],
      power: 2,
      toughness: 1,
    }),
    face({
      name: BOTTOM,
      supertypes: ['legendary'],
      types: ['creature'],
      subtypes: ['Human', 'Monk'],
      power: '*',
      toughness: '*',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'characteristicPt',
            power: { kind: 'countOf', filter: { types: ['land'], controller: 'you' } },
            toughness: { kind: 'countOf', filter: { types: ['land'], controller: 'you' } },
          },
        },
      ],
    }),
  ],
};

const FILLER = Array.from({ length: 6 }, () => 'Forest');

const build = (flipped: boolean) =>
  scenario()
    .define(MONK)
    .seat(0)
    .library(...FILLER)
    .battlefield(MONK.name, { label: 'monk', ...(flipped ? { flipped: true as const } : {}) })
    .battlefield('Forest', { count: 3 })
    .seat(1)
    .library(...FILLER)
    .at('precombatMain')
    .build();

const monkOf = (g: ReturnType<typeof build>): ObjectView => {
  const found = getView(g.state, 0).battlefield.find((o) => o.layout === 'flip');
  if (found === undefined) throw new Error('no flip card on the battlefield');
  return found;
};

describe('the picture', () => {
  test('a flipped permanent is asked for by the top half name and turned; an unflipped one is not', () => {
    expect(artOf(monkOf(build(false)))).toEqual({ name: TOP, back: false });
    expect(artOf(monkOf(build(true)))).toEqual({ name: TOP, back: false, turned: true });
  });

  test('a flip card that is not on the battlefield is never turned', () => {
    expect(artOf({ ...monkOf(build(true)), zone: 'graveyard' })).toEqual({
      name: TOP,
      back: false,
    });
  });

  const draw = (version: 'normal' | 'art_crop', turned: boolean) =>
    renderToStaticMarkup(
      <Art
        name={TOP}
        isToken={false}
        version={version}
        className="pic"
        {...(turned ? { turned: true } : {})}
      />,
    );

  // `imageUrl` finds no SYNTHETIC card, so the test names a real card for the picture.
  const drawReal = (version: 'normal' | 'art_crop', turned: boolean) =>
    renderToStaticMarkup(
      <Art
        name="Budoka Gardener"
        isToken={false}
        version={version}
        className="pic"
        {...(turned ? { turned: true } : {})}
      />,
    );

  test('the whole card picture gets the turned class, the art crop does not', () => {
    expect(drawReal('normal', true)).toContain('pic is-turned');
    expect(drawReal('art_crop', true)).not.toContain('is-turned');
    expect(drawReal('normal', false)).not.toContain('is-turned');
    expect(draw('normal', true)).toBe('');
  });
});

describe('the preview', () => {
  test('the halves are named and the flipped one says it is up', () => {
    expect(faceRole('flip', 0)).toBe('Top half');
    expect(faceRole('flip', 1)).toBe('Flipped half');
    const up = monkOf(build(true));
    expect(up.face).toBe(1);
    expect(up.name).toBe(BOTTOM);
    expect(faceFacts(up)).toContain('Flipped');
    expect(faceFacts(monkOf(build(false)))).not.toContain('Flipped');
  });
});

describe('what the printed half is', () => {
  test('a flipped legendary half is not marked "+Legendary" for a printed top half', () => {
    const flipped = build(true);
    expect(typeChangeNotes(flipped.state, getView(flipped.state, 0))).toEqual({});
    const plain = build(false);
    expect(typeChangeNotes(plain.state, getView(plain.state, 0))).toEqual({});
  });

  test('the note of a power and toughness defined by an ability is the half that is up', () => {
    const flipped = build(true);
    const view = getView(flipped.state, 0);
    const id = monkOf(flipped).id;
    expect(Object.keys(definedPtNotes(flipped.state, view))).toEqual([id]);
    const plain = build(false);
    expect(definedPtNotes(plain.state, getView(plain.state, 0))).toEqual({});
  });
});

describe('the log', () => {
  test('says that the permanent flipped, by the half that is up', () => {
    const g = build(true);
    const id = monkOf(g).id;
    const event: GameEvent = { kind: 'flipped', object: id };
    const text = (before: GameState) => describeEvent(event, before, g.state, 0)?.text ?? 'no line';
    expect(text(g.state)).toBe(`${BOTTOM} flipped.`);
    expect(text(build(false).state)).toBe(`${BOTTOM} flipped.`);
  });
});
