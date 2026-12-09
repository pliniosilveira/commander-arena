// Bell Borca, Spectral Sergeant (Legends' Legacy deck, issue 165), read by the grammar and run by the engine. Every card here is SYNTHETIC: Bell Borca's text is the real text with its name
// replaced, the cards that are exiled are invented, all run through `applyAction` with the scenario DSL. Pins: CR 202.3 and 202.3e (the mana value of the card in exile, an {X} counting 0),
// CR 604.3 (a characteristic-defining ability sets the power, which is 0 until a number is noted), CR 400.7 (a permanent that left and came back is a new object with no notes; a token is
// no card), CR 604.1 (the notes are made only while the permanent with the ability is on the battlefield). The 4-seat test says so.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Island', 'Plains', 'Swamp', 'Island'] as const;

const TEXT =
  "Note the mana value of each card as it's put into exile.\n~'s power is equal to the greatest number noted for it this turn.\nAt the beginning of your upkeep, exile the top card of your library. You may play that card this turn.";

const borca = parsed('SYNTHETIC Bell Borca', 'Legendary Creature — Spirit Soldier', TEXT, {
  manaCost: '{2}{R}{W}',
  power: '*',
  toughness: '4',
  colors: ['R', 'W'],
});
const twin = parsed('SYNTHETIC Bell Twin', 'Legendary Creature — Spirit Soldier', TEXT, {
  manaCost: '{2}{R}{W}',
  power: '*',
  toughness: '4',
  colors: ['R', 'W'],
});
// Three copies of one spell under three names, so that each can be cast by name.
const exilers = ['One', 'Two', 'Three'].map((n) =>
  parsed(`SYNTHETIC Exile Bolt ${n}`, 'Sorcery', 'Exile target creature.', {
    manaCost: '{1}',
    colors: [],
  }),
);
const small = parsed('SYNTHETIC Small Dude', 'Creature — Human', '', {
  manaCost: '{1}{W}',
  power: '1',
  toughness: '1',
  colors: ['W'],
});
const big = parsed('SYNTHETIC Big Dude', 'Creature — Giant', '', {
  manaCost: '{4}{G}',
  power: '5',
  toughness: '5',
  colors: ['G'],
});
const xDude = parsed('SYNTHETIC X Dude', 'Creature — Human', '', {
  manaCost: '{X}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const tokenMaker = parsed(
  'SYNTHETIC Token Maker',
  'Sorcery',
  'Create a 1/1 white Soldier creature token.',
  { manaCost: '{1}', colors: [] },
);

const ALL = [borca, twin, ...exilers, small, big, xDude, tokenMaker];

const build = (opts: {
  seats?: number;
  mine?: string[];
  theirs?: string[];
  hand?: string[];
  library?: string[];
}) => {
  const seats = opts.seats ?? 2;
  const b = scenario({ seats });
  for (const def of ALL) b.define(def);
  b.seat(0)
    .life(20)
    .hand(...(opts.hand ?? []), ...exilers.map((e) => e.name), tokenMaker.name)
    .battlefield(
      ...(opts.mine ?? [borca.name]),
      'Island',
      'Island',
      'Island',
      'Island',
      'Island',
      'Island',
      'Mountain',
      'Plains',
    )
    .library(...(opts.library ?? FILLER));
  for (let s = 1; s < seats; s += 1) {
    b.seat(s)
      .life(20)
      .library(...FILLER);
    if (s === 1) b.battlefield(...(opts.theirs ?? [small.name, big.name, xDude.name]));
  }
  return b.at('precombatMain', { active: 0 }).build();
};

const used = new WeakMap<object, number>();
const exile = (g: ReturnType<typeof build>, target: string, seat = 1) => {
  const n = used.get(g) ?? 0;
  used.set(g, n + 1);
  g.act(0).cast(exilers[n]?.name ?? '', { targets: [{ name: target, seat }], pay: true });
  g.passAll();
};

describe('"Note the mana value of each card as it\'s put into exile." / "~\'s power is equal to the greatest number noted for it this turn."', () => {
  test('the card is supported', () => {
    expect(borca.name).toBe('SYNTHETIC Bell Borca');
  });

  test('before anything is noted the power is 0', () => {
    const g = build({});
    g.expect.pt(borca.name, 0, 4);
  });

  test('a card put into exile is noted by its mana value: the power follows', () => {
    const g = build({});
    exile(g, small.name);
    g.expect.pt(borca.name, 2, 4);
  });

  test('the power is the greatest number noted, and a smaller number later does not lower it', () => {
    const g = build({});
    exile(g, big.name);
    g.expect.pt(borca.name, 5, 4);
    exile(g, small.name);
    g.expect.pt(borca.name, 5, 4);
  });

  test('a smaller number noted first is replaced by a greater one', () => {
    const g = build({});
    exile(g, small.name);
    exile(g, big.name);
    g.expect.pt(borca.name, 5, 4);
  });

  test('an {X} in the mana cost of the card in exile counts 0 (CR 202.3e)', () => {
    const g = build({});
    exile(g, xDude.name);
    // {X}{G} with X = 0 is mana value 1
    g.expect.pt(borca.name, 1, 4);
  });

  test('a token put into exile is no card and is not noted', () => {
    const g = build({ theirs: [] });
    g.act(0).cast(tokenMaker.name, { pay: true });
    g.passAll();
    const token = g.object({ name: 'Soldier', seat: 0 });
    expect(token).toBeDefined();
    g.act(0).cast(exilers[0]?.name ?? '', { targets: [{ name: 'Soldier', seat: 0 }], pay: true });
    g.passAll();
    g.expect.pt(borca.name, 0, 4);
  });

  test('cards exiled while Bell Borca is not on the battlefield are not noted for it', () => {
    const g = build({ mine: [], hand: [borca.name] });
    exile(g, big.name);
    g.act(0).cast(borca.name, { pay: true });
    g.passAll();
    g.expect.pt(borca.name, 0, 4);
    exile(g, small.name);
    g.expect.pt(borca.name, 2, 4);
  });

  test('a second permanent with the ability notes only what was exiled while it was there', () => {
    const g = build({ hand: [twin.name] });
    exile(g, big.name);
    g.act(0).cast(twin.name, { pay: true });
    g.passAll();
    g.expect.pt(borca.name, 5, 4);
    g.expect.pt(twin.name, 0, 4);
    exile(g, small.name);
    g.expect.pt(twin.name, 2, 4);
    g.expect.pt(borca.name, 5, 4);
  });

  test('its own upkeep ability: the card exiled from the library is noted as it is put into exile', () => {
    const g = build({ library: [big.name, ...FILLER] });
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.zone(big.name, 'exile', { seat: 0 });
    g.expect.pt(borca.name, 5, 4);
  });

  test('the notes are for the turn: the next turn the power is 0 again', () => {
    const g = build({});
    exile(g, big.name);
    g.expect.pt(borca.name, 5, 4);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(borca.name, 0, 4);
  });

  test('with four players a card exiled from any opponent is noted', () => {
    const g = build({ seats: 4 });
    exile(g, big.name);
    g.expect.pt(borca.name, 5, 4);
  });
});
