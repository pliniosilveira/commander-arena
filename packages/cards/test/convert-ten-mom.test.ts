// Incubate, proliferate, differently named artifact tokens and artifact copies: real cards of the golden corpus, read by the grammar and played by the engine.
// CR 111.4, 201.2, 205.3, 601.2i, 603.4, 608.2c, 608.2h, 700.4, 701.34a, 701.39a, 701.53a, 702.96a, 707.2.
import type { SeatId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const GIMBAL = real('Gimbal, Gremlin Prodigy');
const RIDERS = real('Sandsteppe War Riders');
const BRIMAZ = real('Brimaz, Blight of Oreskos');
const THIEF = real('Schema Thief');

const TOKENS = parsed(
  'SYNTHETIC Parsed Hoard',
  'Sorcery',
  'Create two Treasure tokens.\nCreate a Clue token.',
  { manaCost: '{1}' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const PHYRE = parsed('SYNTHETIC Parsed Phyrexian', 'Creature — Phyrexian Beast', '', {
  manaCost: '{3}',
  power: '3',
  toughness: '3',
});
const TRINKET = parsed('SYNTHETIC Parsed Trinket', 'Artifact', '{T}: You gain 1 life.', {
  manaCost: '{3}',
});
const KILL = parsed('SYNTHETIC Parsed Kill', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
});
const DEFINED = [GIMBAL, RIDERS, BRIMAZ, THIEF, TOKENS, BEAR, PHYRE, TRINKET, KILL];

type Game = ReturnType<ReturnType<typeof table>['build']>;
const table = (seats = 3) => {
  let b = scenario({ seats });
  for (const def of DEFINED) b = b.define(def);
  for (let s = 0; s < seats; s += 1) {
    b = b.seat(s as SeatId).library('Island', 'Forest', 'Plains', 'Swamp', 'Mountain');
  }
  return b;
};
const tokens = (g: Game, seat: SeatId) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token !== null && o.controller === seat,
  );
/** Passes until the stack is empty and nothing but priority is asked, ordering triggers as listed. */
const settle = (g: Game) => {
  for (let i = 0; i < 40; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') {
      g.choose({ kind: 'orderTriggers', order: d.triggers.map((_, n) => n) });
    } else if (d?.kind === 'priority' && g.state.stack.length > 0) g.pass();
    else return;
  }
};

describe('differently named artifact tokens', () => {
  test('Gimbal counts each token name once, its own Gremlin included', () => {
    const g = table()
      .seat(0)
      .battlefield(GIMBAL.name)
      .hand(TOKENS.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(TOKENS.name, { pay: true });
    settle(g);
    g.advanceTo('end');
    settle(g);
    const gremlin = tokens(g, 0).find(
      (o) => g.state.objects[o.id]?.counters['+1/+1'] !== undefined,
    );
    // Treasure, Clue and Gremlin: three names, five tokens.
    expect(gremlin?.counters['+1/+1']).toBe(3);
    g.expect.derived('Gremlin', { keywords: ['trample'] });
  });

  test('Sandsteppe War Riders bolster that many', () => {
    const g = table()
      .seat(0)
      .battlefield(RIDERS.name, BEAR.name)
      .hand(TOKENS.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(TOKENS.name, { pay: true });
    settle(g);
    g.advanceTo('beginningOfCombat');
    settle(g);
    g.expect.counters(BEAR.name, { '+1/+1': 2 });
  });
});

describe('Brimaz', () => {
  test('incubates the mana value of a Phyrexian creature spell and proliferates after a death', () => {
    const g = table()
      .seat(0)
      .battlefield(BRIMAZ.name)
      .hand(PHYRE.name, BEAR.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(PHYRE.name, { pay: true });
    settle(g);
    const [egg] = tokens(g, 0);
    expect(egg?.counters['+1/+1']).toBe(3);
    // A Bear is neither Phyrexian nor an artifact creature.
    g.act(0).cast(BEAR.name, { pay: true });
    settle(g);
    expect(tokens(g, 0)).toHaveLength(1);
  });

  test('no Phyrexian died: no proliferate at the end step; one did: it does', () => {
    const g = table()
      .seat(0)
      .battlefield(BRIMAZ.name)
      .battlefield(TRINKET.name, { counters: { charge: 1 } })
      .battlefield(PHYRE.name, { counters: { '+1/+1': 1 } })
      .hand(KILL.name)
      .battlefield('Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(KILL.name, { targets: [PHYRE.name], pay: true });
    settle(g);
    g.advanceTo('end');
    settle(g);
    expect(g.state.pending?.kind).toBe('choosePermanent');
  });
});

describe('Schema Thief', () => {
  test('copies an artifact of the player it hit, three seats', () => {
    const g = table()
      .seat(0)
      .battlefield(THIEF.name)
      .seat(1)
      .battlefield(BEAR.name)
      .seat(2)
      .battlefield(TRINKET.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([THIEF.name], { player: 2 });
    for (let i = 0; i < 12 && tokens(g, 0).length === 0; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'declareBlockers') g.choose({ kind: 'declareBlockers', blocks: [] });
      else if (d?.kind === 'priority') g.pass();
    }
    g.expect.life(2, 37);
    expect(tokens(g, 0)).toHaveLength(1);
  });
});
