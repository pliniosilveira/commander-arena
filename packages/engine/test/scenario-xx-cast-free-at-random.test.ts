// "Choose one of them at random. You may cast it without paying its mana cost." (River Song's Diary, the Kellan, the Kid deck, issue 1148): `castFree` with `atRandom` over the cards
// exiled with the permanent. Pins: CR 608.2d (nobody chooses: the seeded generator picks one of the cards), CR 608.2g and 118.9 (the controller may cast that one card as the effect
// resolves, without paying its mana cost), CR 607.2a and 614.1a (the cards a spell exiled as it resolved are linked to the permanent). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-cast-elsewhere.ts, synthetic-life-gain.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const ARCHIVE = 'SYNTHETIC Random Archive'; // exiles instants and sorceries cast from a hand as they resolve; {T}: cast one of them at random for free
const MEND = 'SYNTHETIC Mend'; // {W} instant: gain 3 life
const FILLER = Array.from({ length: 8 }, () => 'Plains');

function game(mends: number) {
  const b = scenario()
    .seat(0)
    .life(20)
    .library(...FILLER)
    .battlefield(ARCHIVE)
    .pool('WWWW');
  for (let i = 0; i < mends; i += 1) b.hand(MEND);
  return b
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

type Game = ReturnType<typeof game>;
const exiled = (g: Game) => g.find({ name: MEND, zone: 'exile' });

function castMends(g: Game, count: number) {
  for (let i = 0; i < count; i += 1) {
    g.act(0).cast({ name: MEND, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
  }
}

describe('validation', () => {
  const withEffect = (effect: object) => {
    const card = syntheticCard(ARCHIVE);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    return {
      ...card,
      faces: [
        {
          ...face,
          abilities: [face.abilities[0], { kind: 'activated', cost: [{ kind: 'tap' }], effect }],
        },
      ],
    };
  };

  test('the card is valid', () => {
    expect(validateCard(syntheticCard(ARCHIVE))).toEqual([]);
  });

  test('atRandom is true, over linked or moved cards, cast and not played, one card', () => {
    const base = { kind: 'castFree', objects: { kind: 'linkedExile' } };
    for (const bad of [
      { ...base, atRandom: false },
      { ...base, atRandom: true, play: true },
      { ...base, atRandom: true, max: 2 },
      { kind: 'castFree', objects: { kind: 'choose', filter: { zone: 'hand' } }, atRandom: true },
    ]) {
      expect(validateCard(withEffect(bad) as never).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
  });
});

describe('"choose one of them at random. You may cast it without paying its mana cost" (CR 608.2d, 608.2g)', () => {
  test('the instants cast from the hand are exiled with it as they resolve', () => {
    const g = game(3);
    castMends(g, 3);
    expect(exiled(g)).toHaveLength(3);
    g.expect.life(0, 29);
  });

  test('one of the cards, picked by the game, is offered alone; cast for free, it resolves', () => {
    const g = game(3);
    castMends(g, 3);
    g.act(0).activate(ARCHIVE);
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.legal).toHaveLength(1);
    const ids = exiled(g).map((o) => o.id);
    const picked = d.legal[0];
    if (picked === undefined) throw new Error('no card offered');
    expect(ids).toContain(picked);
    const nth = ids.indexOf(picked);
    g.act(0).chooseCards({ name: MEND, zone: 'exile', nth });
    g.passAll();
    g.expect.life(0, 32);
    expect(exiled(g)).toHaveLength(2);
    expect(g.find({ name: MEND, zone: 'graveyard' })).toHaveLength(1);
  });

  test('declining casts nothing, and the card stays exiled', () => {
    const g = game(2);
    castMends(g, 2);
    g.act(0).activate(ARCHIVE);
    g.passAll();
    chooseCardsDecision(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.life(0, 26);
    expect(exiled(g)).toHaveLength(2);
  });

  test('with no card exiled with it nothing is asked', () => {
    const g = game(0);
    g.act(0).activate(ARCHIVE);
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });
});
