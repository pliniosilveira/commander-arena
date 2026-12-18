// Glarb deck (issue 1124), flicker group: Splash Portal, Lilysplash Mentor, Gossip's Talent and Long River Lurker read from their real Oracle text and run by the engine at three seats.
// Pins: CR 400.7 and 400.7j (the permanent that returns is a new object, which later parts of the effect find), CR 111.8 (a token that left does not come back), CR 122.6 (enters with a
// counter), CR 603.5 (an optional trigger), CR 603.7 and 603.7c (a delayed triggered ability about one creature), CR 510.2 (combat damage), and the rulings of 2024-07-26 of the four cards.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const PORTAL = real('Splash Portal');
const MENTOR = real('Lilysplash Mentor');
const TALENT = real("Gossip's Talent");
const LURKER = real('Long River Lurker');
// SYNTHETIC: a sorcery that makes a Frog token, to flicker a token (rulings 2024-07-26: it ceases to exist and does not return).
const FROG_TOKEN = parsed(
  'SYNTHETIC Frog Spawning',
  'Sorcery',
  'Create a 1/1 blue Frog creature token.',
  { manaCost: '{U}' },
);
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function base(): ReturnType<typeof scenario> {
  const b = scenario({ seats: 3 })
    .define(PORTAL)
    .define(MENTOR)
    .define(TALENT)
    .define(LURKER)
    .define(FROG_TOKEN);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  return b;
}

describe('Splash Portal', () => {
  function board(): ScenarioGame {
    const b = base();
    b.seat(0)
      .hand(PORTAL.name, FROG_TOKEN.name)
      .battlefield('Island', { count: 4 })
      .battlefield(LURKER.name, { label: 'frog', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'bear', tapped: true });
    b.seat(1).battlefield(BEARS, { label: 'theirs' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('the lowering tests the permanent the flicker returned, on the battlefield, for any of the four types', () => {
    const effect = JSON.stringify(PORTAL.faces[0]?.spell?.effect);
    expect(effect).toContain(
      '"condition":{"kind":"objectMatches","of":{"kind":"moved"},"filter":{"anyOf":[{"subtypes":["Bird"]},{"subtypes":["Frog"]},{"subtypes":["Otter"]},{"subtypes":["Rat"]}]},"inZone":"battlefield"}',
    );
  });

  test('a Frog returns as a new object without its counter, and its controller draws a card (CR 400.7)', () => {
    const g = board();
    g.act(0).cast(PORTAL.name, { targets: ['frog'], pay: true });
    g.passAll();
    g.expect.zone(LURKER.name, 'battlefield', { seat: 0 });
    g.expect.counters('frog', {});
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('a creature of none of the four types returns untapped and draws nothing', () => {
    const g = board();
    g.act(0).cast(PORTAL.name, { targets: ['bear'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.tapped('bear', false);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('only a creature its caster controls is a legal target', () => {
    const g = board();
    g.act(0).cast(PORTAL.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    if (d?.kind !== 'targets') return;
    const legal = d.specs[0]?.legal.map((t) => (t.kind === 'object' ? t.id : null));
    expect(legal).not.toContain(g.id('theirs'));
    expect(legal).toContain(g.id('frog'));
  });

  test('a Frog token exiled this way does not return, and no card is drawn (rulings 2024-07-26, CR 111.8)', () => {
    const g = board();
    g.act(0).cast(FROG_TOKEN.name, { pay: true });
    g.passAll();
    const [token] = g.find({ name: 'Frog', zone: 'battlefield' });
    expect(token).toBeDefined();
    if (token === undefined) return;
    g.act(0).cast(PORTAL.name, { targets: [token.id], pay: true });
    g.passAll();
    expect(g.find({ name: 'Frog', zone: 'battlefield' })).toHaveLength(0);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });
});

describe('Lilysplash Mentor', () => {
  function board(): ScenarioGame {
    const b = base();
    b.seat(0)
      .battlefield('Island', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .battlefield(MENTOR.name, { label: 'mentor' })
      .battlefield(BEARS, { label: 'bear', counters: { '+1/+1': 2 } });
    b.seat(1).battlefield(BEARS, { label: 'theirs' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('another creature its controller controls returns with exactly one +1/+1 counter (CR 122.6, 400.7)', () => {
    const g = board();
    g.act(0).activate('mentor', { targets: ['bear'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.counters('bear', { '+1/+1': 1 });
    g.expect.pt('bear', 3, 3);
    g.expect.invariants();
  });

  test('it targets neither itself nor a creature of another player', () => {
    const g = board();
    g.act(0).activate('mentor');
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    if (d?.kind !== 'targets') return;
    const legal = d.specs[0]?.legal.map((t) => (t.kind === 'object' ? t.id : null));
    expect(legal).toEqual([g.id('bear')]);
  });

  test('it is activated only as a sorcery', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    expect(g.act(0).try.activate('mentor').ok).toBe(false);
  });
});

describe("Gossip's Talent level 3", () => {
  function board(level: number): ScenarioGame {
    const b = base();
    b.seat(0)
      .battlefield(TALENT.name, { label: 'talent', level })
      .battlefield(LURKER.name, { label: 'frog', counters: { '+1/+1': 1 } });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('a creature that dealt combat damage to a player may be exiled and returned, a new object no longer attacking (CR 400.7, 603.5)', () => {
    const g = board(3);
    g.playCombat({ attack: [{ attacker: 'frog', target: { player: 1 } }], until: 'combatDamage' });
    g.expect.life(1, 37);
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    g.expect.zone(LURKER.name, 'battlefield', { seat: 0 });
    g.expect.counters('frog', {});
    g.expect.tapped('frog', false);
    expect(g.state.combat?.attackers.some((a) => a.object === g.id('frog')) ?? false).toBe(false);
    g.expect.invariants();
  });

  test('declining leaves the creature where it is', () => {
    const g = board(3);
    g.playCombat({ attack: [{ attacker: 'frog', target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.counters('frog', { '+1/+1': 1 });
  });

  test('at level 2 the ability is not there yet (CR 716.2a)', () => {
    const g = board(2);
    g.playCombat({ attack: [{ attacker: 'frog', target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});

describe('Long River Lurker', () => {
  function board(): ScenarioGame {
    const b = base();
    b.seat(0)
      .hand(LURKER.name)
      .battlefield('Island', { count: 3 })
      .battlefield(BEARS, { label: 'bear', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'other' });
    b.seat(1).battlefield(BEARS, { label: 'blocker' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  function entered(): ScenarioGame {
    const g = board();
    g.act(0).cast(LURKER.name, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets('bear');
    g.passAll();
    return g;
  }

  test('the lowering is a delayed ability about the target, for any combat damage this turn, whose exile is offered', () => {
    const ability = LURKER.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'entersBattlefield',
    );
    expect(JSON.stringify(ability)).toContain(
      '"kind":"delayedCombatDamage","objects":{"kind":"target","id":"t1"},"to":"any","until":"endOfTurn"',
    );
  });

  test('the target cannot be blocked, and when it deals combat damage it may be flickered (CR 603.7c, 400.7)', () => {
    const g = entered();
    g.playCombat({ attack: [{ attacker: 'bear', target: { player: 1 } }], until: 'combatDamage' });
    g.expect.life(1, 37);
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.counters('bear', {});
    g.expect.invariants();
  });

  test('declining the exile leaves the creature as it is', () => {
    const g = entered();
    g.playCombat({ attack: [{ attacker: 'bear', target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.counters('bear', { '+1/+1': 1 });
  });

  test('another creature dealing combat damage does not trigger it', () => {
    const g = entered();
    g.playCombat({ attack: [{ attacker: 'other', target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });

  test('it ends with the turn: the creature dealing combat damage on a later turn does not trigger it (CR 514.2)', () => {
    const g = entered();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.playCombat({ attack: [{ attacker: 'bear', target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});
