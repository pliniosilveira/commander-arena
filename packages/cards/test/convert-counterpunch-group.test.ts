// Counterpunch deck (issue 242): Acorn Catapult, Footbottom Feast, Sigil Captain, Vish Kal, Nemesis Trap and Chorus of the Conclave. SYNTHETIC cards with the Oracle wording of those, read by the grammar and
// played by the engine. CR 109.4, 118.9, 122.1, 208.1, 401.4, 506.4, 601.2b, 603.4, 608.2c, 608.2h, 702.19.
import { getLegalActions, type SeatId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const CATAPULT = parsed(
  'SYNTHETIC Parsed Catapult',
  'Artifact',
  "{1}, {T}: ~ deals 1 damage to any target. That permanent's controller or that player creates a 1/1 green Squirrel creature token.",
  { manaCost: '{4}' },
);
const FEAST = parsed(
  'SYNTHETIC Parsed Feast',
  'Instant',
  'Put any number of target creature cards from your graveyard on top of your library.\nDraw a card.',
  { manaCost: '{2}{B}' },
);
const CAPTAIN = parsed(
  'SYNTHETIC Parsed Captain',
  'Creature — Rhino Soldier',
  'Whenever a creature you control enters, if that creature is 1/1, put two +1/+1 counters on it.',
  { manaCost: '{1}{G}{W}{W}', power: '3', toughness: '3' },
);
const ARBITER = parsed(
  'SYNTHETIC Parsed Arbiter',
  'Legendary Creature — Vampire',
  "Flying, lifelink\nSacrifice a creature: Put X +1/+1 counters on ~, where X is the sacrificed creature's power.\nRemove all +1/+1 counters from ~: Target creature gets -1/-1 until end of turn for each +1/+1 counter removed this way.",
  { manaCost: '{4}{W}{B}{B}', power: '5', toughness: '5' },
);
const TRAP = parsed(
  'SYNTHETIC Parsed Trap',
  'Instant — Trap',
  "If a white creature is attacking, you may pay {B}{B} rather than pay ~'s mana cost.\nExile target attacking creature. Create a token that's a copy of that creature. Exile it at the beginning of the next end step.",
  { manaCost: '{4}{B}{B}' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const ELF = parsed('SYNTHETIC Parsed Elf', 'Creature — Elf', '', {
  manaCost: '{G}',
  power: '1',
  toughness: '1',
});
const KNIGHT = parsed('SYNTHETIC Parsed Knight', 'Creature — Knight', 'Flying', {
  manaCost: '{W}{W}',
  power: '3',
  toughness: '3',
  colors: ['W'],
});
const ANTHEM = parsed(
  'SYNTHETIC Parsed Anthem',
  'Enchantment',
  'Creatures you control get +1/+1.',
  { manaCost: '{W}{W}{W}' },
);
const SPOOK = parsed('SYNTHETIC Parsed Spook', 'Creature — Spirit', '', {
  manaCost: '{B}',
  power: '2',
  toughness: '1',
});
const DEFINED = [CATAPULT, FEAST, CAPTAIN, ARBITER, TRAP, BEAR, ELF, KNIGHT, ANTHEM, SPOOK];

const game = (seats = 3) => {
  let b = scenario({ seats });
  for (const def of DEFINED) b = b.define(def);
  for (let s = 0; s < seats; s += 1) {
    b = b.seat(s as SeatId).library('Island', 'Forest', 'Plains', 'Swamp', 'Mountain');
  }
  return b;
};

const creatures = (g: ReturnType<ReturnType<typeof game>['build']>, seat: SeatId) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token !== null && o.controller === seat,
  );

describe('Acorn Catapult', () => {
  const start = () =>
    game()
      .seat(0)
      .battlefield(CATAPULT.name)
      .battlefield('Swamp')
      .seat(2)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('a player dealt the damage creates the Squirrel', () => {
    const g = start();
    g.act(0).activate(CATAPULT.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 39);
    expect(creatures(g, 2)).toHaveLength(1);
    expect(creatures(g, 0)).toHaveLength(0);
    expect(creatures(g, 1)).toHaveLength(0);
  });

  test('the controller of the permanent dealt the damage creates it', () => {
    const g = start();
    g.act(0).activate(CATAPULT.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.damage(BEAR.name, 1);
    expect(creatures(g, 2)).toHaveLength(1);
    expect(creatures(g, 0)).toHaveLength(0);
  });
});

describe('Footbottom Feast', () => {
  const start = () =>
    game()
      .seat(0)
      .hand(FEAST.name)
      .graveyard(BEAR.name, ELF.name, KNIGHT.name)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();

  test('the chosen cards go on top in the order the owner chooses, then one is drawn', () => {
    const g = start();
    g.act(0).cast(FEAST.name, { targets: [BEAR.name, ELF.name, KNIGHT.name], pay: true });
    g.passAll();
    const decision = g.state.pending;
    expect(decision?.kind).toBe('arrangeCards');
    expect(decision?.seat).toBe(0);
    if (decision?.kind !== 'arrangeCards') return;
    const named = (name: string) => g.id({ name, zone: 'library' });
    g.choose({
      kind: 'arrangeCards',
      top: [named(ELF.name), named(KNIGHT.name), named(BEAR.name)],
      other: [],
    });
    g.expect.zone(ELF.name, 'hand');
    expect(g.state.seats[0]?.library.slice(0, 2)).toEqual([named(KNIGHT.name), named(BEAR.name)]);
  });

  test('no target: just the card', () => {
    const g = start();
    g.act(0).cast(FEAST.name, { targets: [], pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('one card needs no order', () => {
    const g = start();
    g.act(0).cast(FEAST.name, { targets: [ELF.name], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(ELF.name, 'hand');
  });
});

describe('Sigil Captain', () => {
  const start = (extra: string[] = []) =>
    game()
      .seat(0)
      .battlefield(CAPTAIN.name, ...extra)
      .hand(ELF.name, BEAR.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();

  test('a 1/1 creature gets two counters; another size does not', () => {
    const g = start();
    g.act(0).cast(ELF.name, { pay: true });
    g.passAll();
    g.expect.counters(ELF.name, { '+1/+1': 2 });
    g.act(0).cast(BEAR.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.counters(BEAR.name, {});
  });

  test('a creature made bigger by a static effect is not 1/1', () => {
    const g = start([ANTHEM.name]);
    g.act(0).cast(ELF.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.counters(ELF.name, {});
  });

  test('two Captains: the second finds a 3/3 and does nothing', () => {
    const g = game()
      .seat(0)
      .battlefield(CAPTAIN.name, CAPTAIN.name)
      .hand(ELF.name)
      .battlefield('Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ELF.name, { pay: true });
    for (let i = 0; i < 30 && g.state.pending?.kind !== undefined; i += 1) {
      const d = g.state.pending;
      if (d.kind === 'orderTriggers')
        g.choose({ kind: 'orderTriggers', order: d.triggers.map((_, n) => n) });
      else if (d.kind === 'priority' && g.state.stack.length > 0) g.pass();
      else break;
    }
    g.expect.counters(ELF.name, { '+1/+1': 2 });
  });
});

describe('Vish Kal', () => {
  test('counters from the sacrificed power are removed for that much -1/-1', () => {
    const g = game()
      .seat(0)
      .battlefield(ARBITER.name, BEAR.name)
      .seat(2)
      .battlefield(KNIGHT.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(ARBITER.name, { ability: 2 });
    g.choose({ kind: 'choosePermanents', objects: [g.id(BEAR.name)] });
    g.passAll();
    g.expect.counters(ARBITER.name, { '+1/+1': 2 });
    g.act(0).activate(ARBITER.name, {
      ability: 3,
      targets: [KNIGHT.name],
    });
    g.passAll();
    g.expect.pt(KNIGHT.name, 1, 1);
    g.expect.counters(ARBITER.name, {});
  });
});

describe('Nemesis Trap', () => {
  const start = (attacker: string, ...idle: string[]) =>
    game()
      .seat(1)
      .battlefield(attacker, ELF.name, ...idle)
      .seat(0)
      .hand(TRAP.name)
      .battlefield('Swamp', 'Swamp')
      .at('precombatMain', { active: 1 })
      .build();

  const castable = (g: ReturnType<typeof start>) =>
    getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell');

  test('is cheap only while a white creature attacks, and copies the exiled creature', () => {
    const g = start(KNIGHT.name);
    expect(castable(g)).toBe(false);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack([KNIGHT.name], { player: 0 });
    g.act(1).pass();
    g.act(2).pass();
    expect(castable(g)).toBe(true);
    g.act(0).cast(TRAP.name, { alternative: 'payMana', targets: [KNIGHT.name], pay: true });
    g.passAll();
    g.expect.zone(KNIGHT.name, 'exile');
    const tokens = creatures(g, 0);
    expect(tokens).toHaveLength(1);
    expect(g.find({ name: KNIGHT.name, zone: 'battlefield' }).map((o) => o.id)).toEqual(
      tokens.map((o) => o.id),
    );
    g.advanceTo('end');
    g.passAll();
    expect(creatures(g, 0)).toHaveLength(0);
  });

  test('not offered for a nonwhite attacker, with a white creature standing by', () => {
    const g = start(SPOOK.name, KNIGHT.name);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack([SPOOK.name], { player: 0 });
    g.act(1).pass();
    g.act(2).pass();
    expect(castable(g)).toBe(false);
  });
});

const CHORUS = parsed(
  'SYNTHETIC Parsed Chorus',
  'Legendary Creature — Dryad',
  'As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional +1/+1 counters on it.',
  { manaCost: '{4}{G}{G}{W}{W}', power: '3', toughness: '8' },
);

describe('Chorus of the Conclave', () => {
  const start = (lands: number, chorusSeat: SeatId = 0) => {
    let b = scenario({ seats: 3 });
    for (const def of [CHORUS, BEAR, FEAST]) b = b.define(def);
    for (let s = 0; s < 3; s += 1) b = b.seat(s as SeatId).library('Island', 'Forest');
    return b
      .seat(chorusSeat)
      .battlefield(CHORUS.name)
      .seat(0)
      .battlefield(...Array.from({ length: lands }, () => 'Forest'), 'Swamp')
      .hand(BEAR.name, FEAST.name)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const asked = (g: ReturnType<typeof start>) =>
    g.state.pending?.kind === 'chooseX' ? g.state.pending : null;

  test('the mana paid becomes +1/+1 counters, up to what can be paid', () => {
    const g = start(4);
    g.act(0).cast(BEAR.name);
    expect(asked(g)?.purpose).toBe('anyMana');
    expect(asked(g)?.max).toBe(3);
    g.choose({ kind: 'chooseX', value: 3 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.counters(BEAR.name, { '+1/+1': 3 });
    g.expect.pt(BEAR.name, 5, 5);
  });

  test('paying nothing adds nothing', () => {
    const g = start(5);
    g.act(0).cast(BEAR.name);
    g.choose({ kind: 'chooseX', value: 0 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.counters(BEAR.name, {});
  });

  test('a copy of the spell has the mana paid too (CR 707.10)', () => {
    const copy = parsed(
      'SYNTHETIC Parsed Twin',
      'Instant',
      'Copy target creature spell you control.',
      {
        manaCost: '{B}',
      },
    );
    let b = scenario({ seats: 3 });
    for (const def of [CHORUS, BEAR, copy]) b = b.define(def);
    for (let s = 0; s < 3; s += 1) b = b.seat(s as SeatId).library('Island', 'Forest');
    const g = b
      .seat(0)
      .battlefield(CHORUS.name, 'Forest', 'Forest', 'Forest', 'Forest', 'Swamp')
      .hand(BEAR.name, copy.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BEAR.name);
    g.choose({ kind: 'chooseX', value: 2 });
    g.act(0).payAuto();
    g.act(0).cast(copy.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    const bears = g.find({ name: BEAR.name, zone: 'battlefield' });
    expect(bears.map((o) => o.counters['+1/+1'])).toEqual([2, 2]);
  });

  test('not asked with no spare mana', () => {
    const g = start(1);
    g.act(0).cast(BEAR.name);
    expect(asked(g)).toBeNull();
  });

  test('only the creature spells of its controller', () => {
    const other = start(5, 2);
    other.act(0).cast(BEAR.name);
    expect(asked(other)).toBeNull();
    const mine = start(5);
    mine.act(0).cast(FEAST.name, { targets: [] });
    expect(asked(mine)).toBeNull();
  });
});
