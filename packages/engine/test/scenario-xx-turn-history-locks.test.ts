// "Each opponent who cast a spell this turn can't attack with creatures. Each opponent who attacked with a creature this turn can't cast spells." (Angelic Arbiter, the shape of it):
// the statics `opponentsCantAttack` and `opponentsCantCastSpells` with `casters`; "Players can't cast spells during combat." (`playersCantCastSpells` with `during`) and "Your
// opponents can't search libraries." (`cantSearchLibraries` with `opponents`). CR 101.2, 500.1, 506.1, 508.1, 601.2, 701.23. Cards are SYNTHETIC, defined here; three seats.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition, Effect } from '../src/index';
import { validateCard } from '../src/index';
import { attackForbiddenByOpponents } from '../src/rules/attack-bans';
import { scenario } from '../src/testing/index';

const ARBITER = 'SYNTHETIC History Arbiter';
const SERAPH = 'SYNTHETIC Quiet Seraph';
const HOLD = 'SYNTHETIC Opponents Lock';
const TUTOR = 'SYNTHETIC Tutor';
const MAY = 'SYNTHETIC May Tutor';
const ZAP = 'SYNTHETIC Zap';
const FLASHER = 'SYNTHETIC Flash Arbiter';
const BEARS = 'Grizzly Bears';

const card = (
  name: string,
  abilities: readonly Ability[],
  types: ('creature' | 'instant' | 'enchantment')[] = ['creature'],
  effect?: Effect,
) =>
  singleFace({
    name,
    manaCost: ['1'],
    types,
    colors: [],
    colorIdentity: [],
    ...(types[0] === 'creature' ? { power: 2, toughness: 2 } : {}),
    oracleText: 'test',
    abilities: [...abilities],
    ...(effect === undefined ? {} : { spell: { effect } }),
  });

const ARBITER_ABILITIES: Ability[] = [
  { kind: 'static', static: { kind: 'opponentsCantAttack', who: 'castSpellThisTurn' } },
  {
    kind: 'static',
    static: { kind: 'opponentsCantCastSpells', spells: {}, casters: 'attackedThisTurn' },
  },
];

const search = (optional: boolean): Effect => ({
  kind: 'search',
  player: { kind: 'you' },
  filter: {},
  max: 1,
  destinations: [{ zone: 'hand', count: 1 }],
  reveal: false,
  shuffle: true,
  ...(optional ? { optional: true as const } : {}),
});

const CARDS: CardDefinition[] = [
  card(ARBITER, ARBITER_ABILITIES),
  card(FLASHER, [{ kind: 'keyword', keyword: { kind: 'flash' } }, ...ARBITER_ABILITIES]),
  card(SERAPH, [
    { kind: 'static', static: { kind: 'playersCantCastSpells', spells: {}, during: 'combat' } },
  ]),
  card(
    HOLD,
    [{ kind: 'static', static: { kind: 'cantSearchLibraries', opponents: true } }],
    ['enchantment'],
  ),
  card(ZAP, [], ['instant'], { kind: 'draw', player: { kind: 'you' }, count: 0 }),
  card(TUTOR, [], ['instant'], search(false)),
  card(MAY, [], ['instant'], search(true)),
];

const LIBRARY = ['Plains', 'Island', 'Forest', BEARS];

/** Seat 0 has `mine` on the battlefield; every seat has a Bears, two instants and lands. `active` is in its first main phase. */
function table(mine: string | null, active: 0 | 1 | 2 = 1) {
  let b = scenario({ seats: 3 });
  for (const c of CARDS) b = b.define(c);
  for (const s of [0, 1, 2] as const) {
    b = b
      .seat(s)
      .hand(ZAP, ZAP)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', BEARS)
      .library(...LIBRARY);
  }
  if (mine !== null) b = b.seat(0).battlefield(mine);
  return b.at('precombatMain', { active, turn: 3 }).build();
}

test('the cards are valid', () => {
  for (const c of CARDS) expect(validateCard(c)).toEqual([]);
});

describe('an opponent who cast a spell this turn cannot attack (CR 101.2, 508.1c)', () => {
  const attackers = (g: ReturnType<typeof table>) => {
    g.advanceTo('declareAttackers');
    const d = g.state.pending;
    return d?.kind === 'declareAttackers' ? d.candidates.length : 0;
  };

  test('without a spell cast the opponent attacks', () => {
    expect(attackers(table(ARBITER))).toBe(1);
  });

  test('after a spell the opponent has no attacker', () => {
    const g = table(ARBITER);
    g.act(1).cast(`${ZAP}[0]`, { pay: true });
    g.passAll();
    expect(attackers(g)).toBe(0);
  });

  test('the controller of the permanent is not stopped', () => {
    const g = table(ARBITER, 0);
    g.act(0).cast(`${ZAP}[0]`, { pay: true });
    g.passAll();
    expect(attackers(g)).toBeGreaterThan(0);
  });

  test('the permanent entering later reads the spell already cast (ruling of 2010-08-15)', () => {
    const g = table(null);
    let b = scenario({ seats: 3 });
    for (const c of CARDS) b = b.define(c);
    for (const s of [0, 1, 2] as const) {
      b = b
        .seat(s)
        .battlefield('Mountain', BEARS)
        .library(...LIBRARY);
    }
    const later = b
      .seat(0)
      .hand(FLASHER)
      .seat(1)
      .hand(ZAP)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    later.act(1).cast(ZAP, { pay: true });
    later.passAll();
    later.act(1).pass();
    later.act(2).pass();
    later.act(0).cast(FLASHER, { pay: true });
    later.passAll();
    expect(attackers(later)).toBe(0);
    expect(attackers(g)).toBe(1);
  });

  test('it ends with the permanent', () => {
    const g = table(ARBITER);
    g.act(1).cast(`${ZAP}[0]`, { pay: true });
    g.passAll();
    const id = g.find({ name: ARBITER, zone: 'battlefield' })[0]?.id;
    expect(id).toBeDefined();
    const gone = {
      ...g.state,
      battlefield: g.state.battlefield.filter((o) => o !== id),
    };
    expect(attackForbiddenByOpponents(gone, 1)).toBe(false);
    expect(attackForbiddenByOpponents(g.state, 1)).toBe(true);
  });
});

describe('an opponent who attacked this turn cannot cast spells (CR 101.2, 508.1)', () => {
  test('after declaring attackers the opponent is locked, also after combat; another opponent is not', () => {
    const g = table(ARBITER);
    g.expect.legal(1, { cast: `${ZAP}[0]` });
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 2 });
    g.expect.illegal(1, { cast: `${ZAP}[0]` });
    g.act(1).pass();
    g.expect.legal(2, { cast: `${ZAP}[0]` });
    g.advanceTo('postcombatMain');
    g.expect.illegal(1, { cast: `${ZAP}[0]` });
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(2).pass();
    g.act(0).pass();
    g.expect.legal(1, { cast: `${ZAP}[0]` });
  });

  test('the controller of the permanent may attack and cast', () => {
    const g = table(ARBITER, 0);
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.expect.legal(0, { cast: `${ZAP}[0]` });
  });
});

describe('players cannot cast spells during combat (CR 101.2, 506.1)', () => {
  test('every player, the controller too, in combat only', () => {
    const g = table(SERAPH);
    g.expect.legal(1, { cast: `${ZAP}[0]` });
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(1, { cast: `${ZAP}[0]` });
    g.act(1).pass();
    g.expect.illegal(2, { cast: `${ZAP}[0]` });
    g.act(2).pass();
    g.expect.illegal(0, { cast: `${ZAP}[0]` });
    g.advanceTo('postcombatMain');
    g.expect.legal(1, { cast: `${ZAP}[0]` });
  });
});

describe('opponents cannot search libraries (CR 701.23, 101.2)', () => {
  const searcher = (seat: 0 | 1, name: string) => {
    let b = scenario({ seats: 3 });
    for (const c of CARDS) b = b.define(c);
    for (const s of [0, 1, 2] as const) {
      b = b
        .seat(s)
        .library(...LIBRARY)
        .battlefield('Mountain');
    }
    const g = b
      .seat(0)
      .battlefield(HOLD)
      .seat(seat)
      .hand(name)
      .at('precombatMain', { active: seat, turn: 3 })
      .build();
    const mark = g.mark();
    g.act(seat).cast(name, { pay: true });
    g.passAll();
    return { g, mark };
  };

  test('an opponent finds nothing, and a mandatory search still shuffles', () => {
    const { g, mark } = searcher(1, TUTOR);
    g.expect.noEvent({ kind: 'librarySearched' }, { since: mark });
    g.expect.eventLog([{ kind: 'libraryShuffled', seat: 1 }], { since: mark });
    g.expect.librarySize(1, 4);
  });

  test('an opponent is not offered a "may search", so nothing is shuffled', () => {
    const { g, mark } = searcher(1, MAY);
    g.expect.noEvent({ kind: 'libraryShuffled' }, { since: mark });
  });

  test('the controller searches', () => {
    const { g } = searcher(0, TUTOR);
    expect(g.state.pending?.kind).toBe('chooseCards');
  });
});
