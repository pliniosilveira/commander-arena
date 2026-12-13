// "You may cast an artifact spell from your hand or graveyard by paying life equal to its mana value rather than paying its mana cost." (Anrakyr the Traveller shape): `castFree` with a `choose`
// selector over the hand with `alsoGraveyard`, and `lifeForMana`. Pins: CR 608.2g (cast as the effect resolves), CR 118.9 (the life is an alternative cost), CR 119.4 (life that
// cannot be paid), CR 601.2 (a card cast from a graveyard goes to the stack), CR 109.5 (your hand and graveyard only). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const CAST: Effect = {
  kind: 'castFree',
  objects: { kind: 'choose', filter: { zone: 'hand', types: ['artifact'] }, alsoGraveyard: true },
  lifeForMana: true,
};

const sorcery = (name: string, effect: Effect) =>
  singleFace({
    name,
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'SYNTHETIC test',
    spell: { targets: [], effect },
  });

const RITE = 'SYNTHETIC Life Rite';
const rite = sorcery(RITE, CAST);
const RELIC = 'SYNTHETIC Three Relic';
const relic = singleFace({
  name: RELIC,
  manaCost: ['3'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC test',
});
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const table = (configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
  configure(
    scenario({ seats: 3 })
      .define(rite)
      .define(relic)
      .seat(0)
      .life(40)
      .library(...FILLER)
      .battlefield('Swamp'),
  )
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

test('the card is valid, and the graveyard needs the hand filter', () => {
  expect(validateCard(rite)).toEqual([]);
  const bad = sorcery('SYNTHETIC Bad Life Rite', {
    ...CAST,
    objects: { kind: 'choose', filter: { zone: 'graveyard', types: ['artifact'] } },
  } as Effect);
  expect(validateCard(bad)).not.toEqual([]);
});

describe('cast from the hand or the graveyard for life', () => {
  test('an artifact card of the hand is cast for its mana value in life', () => {
    const g = table((b) => b.hand(RITE, RELIC));
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).legal).toEqual([g.id({ name: RELIC, zone: 'hand' })]);
    expect(chooseCardsDecision(g).prompt).toContain('hand or graveyard');
    g.act(0).chooseCards({ name: RELIC, seat: 0, zone: 'hand' });
    g.expect.life(0, 37);
    g.passAll();
    g.expect.zone(RELIC, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('an artifact card of the graveyard is cast the same way', () => {
    const g = table((b) => b.hand(RITE).graveyard(RELIC));
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).legal).toEqual([g.id({ name: RELIC, zone: 'graveyard' })]);
    g.act(0).chooseCards({ name: RELIC, seat: 0, zone: 'graveyard' });
    g.expect.life(0, 37);
    g.passAll();
    g.expect.zone(RELIC, 'battlefield', { seat: 0 });
  });

  test('both places are offered together; an opponent graveyard and a nonartifact are not', () => {
    const g = table((b) =>
      b.hand(RITE, RELIC).graveyard(RELIC).seat(1).graveyard(RELIC).seat(0).hand('Grizzly Bears'),
    );
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).legal).toHaveLength(2);
  });

  test('with too little life the card is not offered (CR 119.4)', () => {
    const g = scenario({ seats: 3 })
      .define(rite)
      .define(relic)
      .seat(0)
      .life(2)
      .library(...FILLER)
      .battlefield('Swamp')
      .hand(RITE, RELIC)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.expect.zone(RELIC, 'hand', { seat: 0 });
  });
});
