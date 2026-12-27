// The last cards of the top 2,000, group 6: their REAL Oracle texts (the golden corpus) go through the grammar with no override and are played through applyAction.
import { readFileSync } from 'node:fs';
import type { CardDefinition, SeatId } from '@commander-arena/engine';
import { checkInvariants, getLegalActions, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const synthetic = (card: Parameters<typeof syntheticCard>[0]) =>
  importCard(syntheticCard(card), undefined, NO_OVERRIDES).definition;

const creature = (name: string, typeLine: string, power: string, toughness: string, text = '') =>
  synthetic({ name, manaCost: '{1}{G}', typeLine, oracleText: text, power, toughness });

const BEAR = creature('SYNTHETIC Bear', 'Creature — Bear', '2', '2');
const ELF = creature('SYNTHETIC Elf', 'Creature — Elf Scout', '1', '1');

function table(
  cards: readonly CardDefinition[],
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 3,
  seed = 1,
) {
  let s = scenario({ seats }).seed(seed);
  for (const card of cards) s = s.define(card);
  // The configured cards go on top of each library; twenty Plains lie below them.
  s = configure(s);
  for (let i = 0; i < seats; i += 1)
    s = s.seat(i).library(...Array.from({ length: 20 }, () => 'Plains'));
  return s.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'payMana') g.act(d.seat).payAuto();
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

const seatOf = (g: ScenarioGame, n: SeatId) => {
  const s = g.state.seats[n];
  if (s === undefined) throw new Error(`no seat ${n}`);
  return s;
};

const life = (g: ScenarioGame, n: SeatId) => seatOf(g, n).life;

describe('Ingenious Artillerist', () => {
  const ARTILLERIST = real('Ingenious Artillerist');
  const TWO_TREASURES = synthetic({
    name: 'SYNTHETIC Coffer',
    manaCost: '{G}',
    typeLine: 'Sorcery',
    oracleText: 'Create two Treasure tokens.',
  });
  const RELIC = synthetic({
    name: 'SYNTHETIC Relic',
    manaCost: '{G}',
    typeLine: 'Artifact',
    oracleText: '',
  });

  test('each opponent is dealt as much damage as artifacts entered together', () => {
    const g = table([ARTILLERIST, TWO_TREASURES, RELIC], (b) =>
      b
        .seat(0)
        .battlefield(ARTILLERIST.name, 'Forest', 'Forest')
        .hand(TWO_TREASURES.name, RELIC.name),
    );
    const before = [life(g, 0), life(g, 1), life(g, 2)];
    g.act(0).cast(TWO_TREASURES.name);
    settle(g);
    expect(life(g, 1)).toBe((before[1] ?? 0) - 2);
    expect(life(g, 2)).toBe((before[2] ?? 0) - 2);
    expect(life(g, 0)).toBe(before[0]);
    g.act(0).cast(RELIC.name);
    settle(g);
    expect(life(g, 1)).toBe((before[1] ?? 0) - 3);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Phyrexian Obliterator', () => {
  const OBLITERATOR = real('Phyrexian Obliterator');
  const BOLT = synthetic({
    name: 'SYNTHETIC Bolt',
    manaCost: '{G}',
    typeLine: 'Instant',
    oracleText: 'SYNTHETIC Bolt deals 3 damage to target creature.',
  });

  test('the controller of the damage source sacrifices that many permanents', () => {
    const g = table([OBLITERATOR, BOLT, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(OBLITERATOR.name)
        .seat(2)
        .battlefield('Forest', 'Plains', BEAR.name, 'Island')
        .hand(BOLT.name),
    );
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(BOLT.name, { targets: [OBLITERATOR.name] });
    settle(g);
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'choosePermanent', seat: 2, min: 3, max: 3 });
    g.act(2).choosePermanents('Forest', 'Plains', 'Island');
    g.expect.zone(BEAR.name, 'battlefield');
    g.expect.zone('Forest', 'graveyard');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Fomori Vault', () => {
  const VAULT = real('Fomori Vault');
  const ROCK = synthetic({
    name: 'SYNTHETIC Rock',
    manaCost: '{2}',
    typeLine: 'Artifact',
    oracleText: '',
  });

  const build = (artifacts: number) =>
    table([VAULT, ROCK, BEAR, ELF], (b) =>
      b
        .seat(0)
        .battlefield(VAULT.name, 'Plains', 'Plains', 'Plains', ...Array(artifacts).fill(ROCK.name))
        .hand(ELF.name)
        .library(BEAR.name, 'Island', 'Plains', 'Plains', 'Plains'),
    );

  test('looks at as many cards as artifacts controlled and keeps one', () => {
    const g = build(3);
    g.act(0).activate(VAULT.name);
    settle(g);
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(BEAR.name);
    settle(g);
    g.expect.zone(BEAR.name, 'hand');
    g.expect.zone(ELF.name, 'graveyard');
    expect(seatOf(g, 0).library.length).toBe(24);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('with no artifacts nothing is looked at', () => {
    const g = build(0);
    g.act(0).activate(VAULT.name);
    settle(g);
    expect(g.state.pending?.kind).toBe('priority');
    expect(seatOf(g, 0).library.length).toBe(25);
  });
});

describe('Call Forth the Tempest', () => {
  const TEMPEST = real('Call Forth the Tempest');
  const OX = creature('SYNTHETIC Ox', 'Creature — Ox', '1', '5');
  const MOUNTAINS = Array.from({ length: 12 }, () => 'Mountain');

  test('damage to opposing creatures is the mana value of the other spells cast this turn, cascades included', () => {
    const g = table([TEMPEST, BEAR, ELF, OX], (b) =>
      b
        .seat(0)
        .battlefield(BEAR.name, ...MOUNTAINS, 'Forest', 'Forest')
        .hand(ELF.name, TEMPEST.name)
        .library(ELF.name)
        .seat(1)
        .battlefield(OX.name)
        .seat(2)
        .battlefield(OX.name),
    );
    g.act(0).cast(ELF.name);
    settle(g);
    g.act(0).cast(TEMPEST.name);
    // Two cascade triggers: the first finds the Elf in the library (mana value 2), cast for free.
    for (let i = 0; i < 40; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'payMana') g.act(d.seat).payAuto();
      else if (d?.kind === 'confirmOptional') g.act(d.seat).accept();
      else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
      else break;
    }
    // Elf (2) + cascaded Elf (2) = 4 damage to each opposing creature; the caster's creatures are spared.
    expect(g.state.pending?.kind).toBe('priority');
    for (const id of g.state.battlefield) {
      const obj = g.state.objects[id];
      if (obj?.controller !== 0) expect(obj?.damage ?? 0).toBe(4);
    }
    g.expect.zone(BEAR.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe("Galadriel's Dismissal", () => {
  const DISMISSAL = real("Galadriel's Dismissal");
  const phasedOut = (g: ScenarioGame) =>
    Object.values(g.state.objects).filter((o) => o.zone === 'phased').length;

  const build = () =>
    table([DISMISSAL, BEAR, ELF], (b) =>
      b
        .seat(0)
        .battlefield('Plains', 'Plains', 'Plains', 'Plains', BEAR.name)
        .hand(DISMISSAL.name)
        .seat(2)
        .battlefield(BEAR.name, ELF.name),
    );

  test('not kicked: the one target creature phases out', () => {
    const g = build();
    g.act(0).cast(DISMISSAL.name, { kicked: false, targets: [`${BEAR.name}[1]`] });
    settle(g);
    expect(phasedOut(g)).toBe(1);
  });

  test('kicked: every creature the target player controls phases out instead', () => {
    const g = build();
    g.act(0).cast(DISMISSAL.name, { kicked: true, targets: [{ player: 2 }] });
    settle(g);
    expect(phasedOut(g)).toBe(2);
    g.expect.zone(BEAR.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Case of the Locked Hothouse', () => {
  const CASE = real('Case of the Locked Hothouse');
  const PINE = synthetic({
    name: 'SYNTHETIC Pine',
    manaCost: '{G}',
    typeLine: 'Enchantment',
    oracleText: '',
  });
  const TOME = synthetic({
    name: 'SYNTHETIC Tome',
    manaCost: '{G}',
    typeLine: 'Sorcery',
    oracleText: 'You gain 1 life.',
  });
  const LANDS = Array.from({ length: 7 }, () => 'Forest');

  const build = (top: string, lands: readonly string[]) =>
    table([CASE, PINE, TOME, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(CASE.name, ...lands)
        .library(...(lands.length === 7 ? ['Island', top] : [top])),
    );

  const legalTop = (g: ScenarioGame) => {
    const top = seatOf(g, 0).library[0];
    return getLegalActions(g.state, 0).filter(
      (a) => (a.kind === 'castSpell' || a.kind === 'playLand') && a.object === top,
    ).length;
  };

  test('unsolved, the top card cannot be played', () => {
    const g = build(BEAR.name, LANDS.slice(0, 6));
    expect(legalTop(g)).toBe(0);
  });

  test('solved at the end step with seven lands: lands, creatures and enchantments from the top', () => {
    for (const [top, playable] of [
      [BEAR.name, true],
      [PINE.name, true],
      ['Forest', true],
      [TOME.name, false],
    ] as const) {
      const g = build(top, LANDS);
      // End step: the Case solves; then it is turn 4 of seat 1, so come back round to seat 0.
      for (let i = 0; i < 200; i += 1) {
        const d = g.state.pending;
        if (g.state.turn.activeSeat === 0 && g.state.turn.step === 'precombatMain' && i > 5) break;
        if (d?.kind === 'declareAttackers') g.act(d.seat).noAttackers();
        else if (d?.kind === 'priority') g.act(d.seat).pass();
        else if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(...d.legal.slice(0, d.min));
        else break;
      }
      expect(g.state.turn.activeSeat).toBe(0);
      expect(legalTop(g) > 0, top).toBe(playable);
      expect(checkInvariants(g.state)).toEqual([]);
    }
  });
});

describe('Ulamog, the Defiler', () => {
  const ULAMOG = real('Ulamog, the Defiler');
  const GIANT = synthetic({
    name: 'SYNTHETIC Colossus',
    manaCost: '{7}',
    typeLine: 'Creature — Golem',
    oracleText: '',
    power: '7',
    toughness: '7',
  });
  const FORESTS = Array.from({ length: 10 }, () => 'Forest');

  test('half the library exiled, counters from the greatest mana value in exile, annihilator X', () => {
    const g = table([ULAMOG, GIANT, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(...FORESTS)
        .hand(ULAMOG.name)
        .seat(1)
        .library(GIANT.name, 'Plains')
        .seat(2)
        .battlefield(
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          BEAR.name,
        ),
    );
    g.act(0).cast(ULAMOG.name);
    g.act(0).payAuto();
    g.act(0).chooseTargets({ player: 1 });
    settle(g);
    // 22 cards, half rounded up, the top ones.
    expect(seatOf(g, 1).library.length).toBe(11);
    g.expect.zone(GIANT.name, 'exile');
    g.expect.pt(ULAMOG.name, 14, 14);
    expect(g.state.objects[g.state.battlefield.at(-1) ?? 'o0']?.counters['+1/+1']).toBe(7);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('it enters from exile and counts itself; annihilator X takes that many permanents from the defender', () => {
    const g = table([ULAMOG, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(ULAMOG.name, { counters: { '+1/+1': 2 } })
        .seat(2)
        .battlefield('Forest', 'Forest', 'Forest', BEAR.name),
    );
    g.act(0).pass();
    for (let i = 0; i < 20 && g.state.pending?.kind !== 'declareAttackers'; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'priority') break;
      g.act(d.seat).pass();
    }
    g.act(0).attack(ULAMOG.name, { player: 2 });
    for (let i = 0; i < 10; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
      else break;
    }
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 2, min: 2, max: 2 });
    g.act(2).choosePermanents('Forest[0]', BEAR.name);
    g.expect.zone(BEAR.name, 'graveyard');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a card exiled face down has no mana value', () => {
    const HIDE = synthetic({
      name: 'SYNTHETIC Hide',
      manaCost: '{G}',
      typeLine: 'Sorcery',
      oracleText: "Exile the top two cards of target opponent's library face down.",
    });
    const g = table([ULAMOG, GIANT, HIDE], (b) =>
      b
        .seat(0)
        .battlefield(...FORESTS, 'Forest')
        .hand(HIDE.name, ULAMOG.name)
        .seat(1)
        .library(GIANT.name),
    );
    g.act(0).cast(HIDE.name, { targets: [{ player: 1 }] });
    settle(g);
    g.expect.zone(GIANT.name, 'exile');
    g.act(0).cast(ULAMOG.name);
    g.act(0).payAuto();
    g.act(0).chooseTargets({ player: 2 });
    settle(g);
    // Seat 2 exiled Plains only (mana value 0) and the Colossus is face down.
    g.expect.pt(ULAMOG.name, 7, 7);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Ancient Brass Dragon', () => {
  const DRAGON = real('Ancient Brass Dragon');
  const HUGE = synthetic({
    name: 'SYNTHETIC Behemoth',
    manaCost: '{25}',
    typeLine: 'Creature — Beast',
    oracleText: '',
    power: '9',
    toughness: '9',
  });

  test('the roll limits the total mana value of creature cards taken from any graveyard', () => {
    const g = table([DRAGON, BEAR, ELF, HUGE], (b) =>
      b
        .seat(0)
        .battlefield(DRAGON.name)
        .graveyard(HUGE.name)
        .seat(1)
        .graveyard(BEAR.name)
        .seat(2)
        .graveyard(ELF.name),
    );
    g.act(0).pass();
    for (let i = 0; i < 20 && g.state.pending?.kind !== 'declareAttackers'; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'priority') break;
      g.act(d.seat).pass();
    }
    g.act(0).attack(DRAGON.name, { player: 1 });
    for (let i = 0; i < 30 && g.state.pending?.kind !== 'targets'; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
      else break;
    }
    expect(g.state.pending).toMatchObject({ kind: 'targets', seat: 0 });
    const pending = g.state.pending;
    const slot = pending?.kind === 'targets' ? pending.specs[0] : undefined;
    const limit = slot?.totalManaValueAtMost ?? -1;
    expect(limit).toBeGreaterThanOrEqual(1);
    expect(limit).toBeLessThanOrEqual(20);
    // Every creature card of every graveyard is a candidate, but the total has to fit the roll: the {25} creature never does.
    expect(slot?.legal.length).toBe(3);
    expect(() => g.act(0).chooseTargets(HUGE.name)).toThrow(/total mana value/u);
    g.act(0).chooseTargets(...(limit >= 3 ? [BEAR.name, ELF.name] : [ELF.name]));
    settle(g);
    if (limit >= 3) {
      const taken = g.state.battlefield.map((id) => g.state.objects[id]);
      expect(taken.filter((o) => o?.owner !== 0 && o?.controller === 0).length).toBe(2);
    }
    g.expect.zone(HUGE.name, 'graveyard');
    expect(life(g, 1)).toBe(33);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Delina, Wild Mage', () => {
  const DELINA = real('Delina, Wild Mage');

  const attackAndRoll = (accept: boolean, seed: number) => {
    const g = table([DELINA], (b) => b.seat(0).battlefield(DELINA.name), 3, seed);
    g.act(0).pass();
    for (let i = 0; i < 20 && g.state.pending?.kind !== 'declareAttackers'; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'priority') break;
      g.act(d.seat).pass();
    }
    g.act(0).attack(DELINA.name, { player: 1 });
    let offers = 0;
    let rolls = 0;
    for (let i = 0; i < 60; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'targets') g.act(d.seat).chooseTargets(DELINA.name);
      else if (d?.kind === 'confirmOptional') {
        offers += 1;
        if (accept) g.act(d.seat).accept();
        else g.act(d.seat).decline();
      } else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
      else if (d?.kind === 'chooseOption') g.act(d.seat).chooseOption(String(d.options[0]));
      else break;
    }
    rolls = g.events.filter((e) => e.kind === 'dieRolled').length;
    return { g, offers, rolls };
  };

  test('a tapped, attacking, non-legendary copy for each roll; 15 or more offers another roll', () => {
    let sawOffer = false;
    for (let seed = 1; seed <= 12; seed += 1) {
      const { g, offers, rolls } = attackAndRoll(true, seed);
      const tokens = g.state.battlefield
        .map((id) => g.state.objects[id])
        .filter((o) => o?.card === null);
      expect(tokens.length).toBe(rolls);
      expect(offers).toBe(rolls - 1);
      sawOffer ||= offers > 0;
      expect(tokens.every((t) => t?.tapped === true)).toBe(true);
      expect(g.state.combat?.attackers.length).toBe(1 + rolls);
      expect(checkInvariants(g.state)).toEqual([]);
    }
    expect(sawOffer).toBe(true);
  });

  test('declining stops after one token, and the token is exiled at end of combat', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const { g, rolls } = attackAndRoll(false, seed);
      expect(rolls).toBe(1);
      for (let i = 0; i < 40 && g.state.turn.phase === 'combat'; i += 1) {
        const d = g.state.pending;
        if (d?.kind === 'declareBlockers') g.act(d.seat).noBlocks();
        else if (d?.kind === 'priority') g.act(d.seat).pass();
        else if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers();
        else break;
      }
      expect(g.state.battlefield.filter((id) => g.state.objects[id]?.card === null)).toHaveLength(
        0,
      );
      expect(checkInvariants(g.state)).toEqual([]);
    }
  });
});

describe('Walk-In Closet // Forgotten Cellar', () => {
  const ROOM = real('Walk-In Closet // Forgotten Cellar');
  const ZAP = synthetic({
    name: 'SYNTHETIC Zap',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'You gain 1 life.',
  });

  test('unlocking the Cellar lets spells be cast from the graveyard this turn, and cards are exiled instead', () => {
    const g = table([ROOM, ZAP, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(
          ...Array.from({ length: 6 }, () => 'Swamp'),
          'Forest',
          'Forest',
          'Forest',
          'Forest',
          'Mountain',
        )
        .hand(ROOM.name)
        .graveyard(ZAP.name),
    );
    g.act(0).cast(ROOM.name, { face: 0, pay: true });
    settle(g);
    g.act(0).unlock(ROOM.name, 1, { pay: true });
    settle(g);
    g.act(0).cast(ZAP.name);
    g.act(0).payAuto();
    settle(g);
    expect(life(g, 0)).toBe(41);
    // Cast from the graveyard, and as it would go back there it is exiled.
    g.expect.zone(ZAP.name, 'exile');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Urabrask // The Great Work', () => {
  const URABRASK = real('Urabrask // The Great Work');
  const ZAP = synthetic({
    name: 'SYNTHETIC Zap',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'You gain 1 life.',
  });

  test('three spells, then it transforms and chapter I hits an opponent and their creatures', () => {
    const g = table([URABRASK, ZAP, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(URABRASK.name, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
        .hand(ZAP.name, { count: 3 })
        .seat(1)
        .battlefield(BEAR.name)
        .seat(2)
        .battlefield(BEAR.name),
    );
    for (let i = 0; i < 3; i += 1) {
      g.act(0).cast(`${ZAP.name}[0]`);
      g.act(0).payAuto();
      g.act(0).chooseTargets({ player: 1 });
      settle(g);
    }
    g.act(0).activate(URABRASK.name);
    g.act(0).payAuto();
    settle(g);
    g.act(0).chooseTargets({ player: 1 });
    settle(g);
    expect(life(g, 1)).toBe(40 - 3 - 3);
    expect(life(g, 2)).toBe(40);
    // The targeted player's creature dies; the other opponent's is not theirs to hit.
    const inZone = (zone: string, seat: number) =>
      Object.values(g.state.objects).filter((o) => o.zone === zone && o.owner === seat).length;
    expect(inZone('graveyard', 1)).toBe(1);
    expect(inZone('battlefield', 2)).toBe(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('chapter III casts instants from any graveyard, exiles them and returns the front face', () => {
    let s = scenario({ seats: 3 }).define(URABRASK).define(ZAP);
    s = s
      .seat(0)
      .battlefield(URABRASK.name, { face: 1, counters: { lore: 2 } })
      .battlefield('Mountain', 'Mountain')
      .seat(2)
      .graveyard(ZAP.name);
    for (let i = 0; i < 3; i += 1) s = s.seat(i).library('Plains', 'Plains', 'Plains');
    const g = s.at('upkeep', { active: 0, turn: 3 }).build();
    for (let i = 0; i < 10 && g.state.turn.phase !== 'precombatMain'; i += 1) g.passAll();
    settle(g);
    expect(g.state.battlefield.map((id) => g.state.objects[id]?.face ?? 0)).toContain(0);
    g.act(0).cast({ name: ZAP.name, zone: 'graveyard', seat: 2 });
    g.act(0).payAuto();
    settle(g);
    // The returned front face sees the spell cast, and pings an opponent.
    g.act(0).chooseTargets({ player: 2 });
    settle(g);
    expect(life(g, 2)).toBe(39);
    expect(life(g, 0)).toBe(41);
    g.expect.zone(ZAP.name, 'exile');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Season of Gathering', () => {
  const SEASON = real('Season of Gathering');
  const ROCK = synthetic({
    name: 'SYNTHETIC Rock',
    manaCost: '{2}',
    typeLine: 'Artifact',
    oracleText: '',
  });
  const OX = creature('SYNTHETIC Ox', 'Creature — Ox', '3', '5');

  const build = () =>
    table([SEASON, ROCK, OX, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(OX.name, ROCK.name, ...Array.from({ length: 6 }, () => 'Forest'))
        .hand(SEASON.name)
        .seat(1)
        .battlefield(ROCK.name, BEAR.name),
    );

  const offered = (g: ScenarioGame) => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseModes') throw new Error('expected the modes');
    return d;
  };

  test('the modes chosen add up to at most five pawprints, and are done in printed order', () => {
    const g = build();
    g.act(0).cast(SEASON.name);
    const d = offered(g);
    expect(d.max).toBe(5);
    expect(d.modes.map((m) => m.pawprints)).toEqual([1, 2, 3]);
    const weight = (set: readonly number[]) => set.reduce((n, i) => n + i + 1, 0);
    expect(d.sets.every((set) => weight(set) <= 5)).toBe(true);
    expect(d.sets.map((set) => set.join(''))).toContain('00000');
    expect(d.sets.map((set) => set.join(''))).toContain('');
    expect(d.sets.map((set) => set.join(''))).not.toContain('22');
    // One counter, then the artifacts, then the cards: 1 + 2 would leave no room for the draw, so 0, 0 and 2.
    g.act(0).chooseModes(0, 0, 2);
    g.act(0).payAuto();
    g.passAll();
    for (let i = 0; i < 2; i += 1) {
      const pick = g.state.pending;
      if (pick?.kind === 'choosePermanent') g.act(0).choosePermanents(OX.name);
    }
    settle(g);
    g.expect.pt(OX.name, 5, 7);
    // Greatest power 5.
    expect(seatOf(g, 0).hand.length).toBe(5);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('destroys every artifact or every enchantment, as chosen on resolution', () => {
    const g = build();
    g.act(0).cast(SEASON.name);
    g.act(0).chooseModes(1);
    g.act(0).payAuto();
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    g.act(0).chooseOption('Artifact');
    settle(g);
    expect(g.state.battlefield.map((id) => g.state.objects[id]?.card)).toHaveLength(8);
    expect(seatOf(g, 1).graveyard).toHaveLength(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('no mode at all is a legal choice', () => {
    const g = build();
    g.act(0).cast(SEASON.name);
    g.act(0).chooseModes();
    g.act(0).payAuto();
    settle(g);
    g.expect.zone(SEASON.name, 'graveyard');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
