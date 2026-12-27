// The last cards of the top 2,500, group 1 (costs and casting permissions): their REAL Oracle texts, played through applyAction.
import { applyAction, checkInvariants, getLegalActions } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { BEAR, creature, ELF, real, settle, synthetic, table } from './top2500-g1-helpers';

const castable = (g: ReturnType<typeof table>, seat: 0 | 1 | 2) =>
  getLegalActions(g.state, seat).flatMap((a) =>
    a.kind === 'castSpell' || a.kind === 'playLand' ? [a] : [],
  );

describe('Crystal Skull, Isu Spyglass', () => {
  const SKULL = real('Crystal Skull, Isu Spyglass');
  const RELIC = synthetic({
    name: 'SYNTHETIC Relic',
    manaCost: '{1}',
    typeLine: 'Artifact',
    oracleText: '',
  });
  const HERO = synthetic({
    name: 'SYNTHETIC Hero',
    manaCost: '{1}{G}',
    typeLine: 'Legendary Creature — Elf',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const PLAIN = creature('SYNTHETIC Plain Bear', 'Creature — Bear', '2', '2');
  const RELIC_LAND = synthetic({
    name: 'SYNTHETIC Artifact Land',
    typeLine: 'Artifact Land',
    oracleText: '{T}: Add {C}.',
  });

  const onTop = (top: string, seats = 3) =>
    table(
      [SKULL, RELIC, HERO, PLAIN, RELIC_LAND],
      (b) =>
        b
          .seat(0)
          .library(top, 'Island', 'Island')
          .battlefield(SKULL.name, 'Forest', 'Forest', 'Forest'),
      seats,
    );

  test.each([RELIC, HERO, RELIC_LAND])(
    'a historic card on top may be used: $faces.0.name',
    (card) => {
      const g = onTop(card.faces[0]?.name ?? '');
      const top = g.state.seats[0]?.library[0];
      expect(castable(g, 0).some((a) => a.object === top)).toBe(true);
      // Only its controller.
      expect(castable(g, 1).some((a) => a.object === top)).toBe(false);
      expect(checkInvariants(g.state)).toEqual([]);
    },
  );

  test.each([PLAIN.faces[0]?.name ?? '', 'Forest'])(
    'a card that is not historic may not: %s',
    (name) => {
      const g = onTop(name);
      const top = g.state.seats[0]?.library[0];
      expect(castable(g, 0).some((a) => a.object === top)).toBe(false);
    },
  );

  test('a historic spell is cast from the top for its cost', () => {
    const g = onTop(RELIC.faces[0]?.name ?? '');
    g.act(0).cast(RELIC.name, { pay: true });
    settle(g);
    g.expect.zone(RELIC.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Temur Battlecrier', () => {
  const CRIER = real('Temur Battlecrier');
  const BIG = creature('SYNTHETIC Big', 'Creature — Beast', '4', '4');
  const SPELL = synthetic({
    name: 'SYNTHETIC Divination',
    manaCost: '{2}{U}',
    typeLine: 'Instant',
    oracleText: 'Draw two cards.',
  });

  const setup = (active: 0 | 1, big: number) =>
    table(
      [CRIER, BIG, SPELL],
      (b) =>
        b
          .seat(0)
          .hand(SPELL.name)
          .battlefield(CRIER.name, ...Array.from({ length: big }, () => BIG.name), 'Island')
          .seat(1)
          .battlefield(BIG.name, BIG.name),
      3,
      active,
    );
  const canCast = (g: ReturnType<typeof setup>) => {
    // Priority passes to seat 0 in the turn of another player.
    for (let i = 0; i < 3 && g.deciding !== 0; i += 1) g.pass();
    expect(g.deciding).toBe(0);
    const inHand = g.state.seats[0]?.hand[0];
    return castable(g, 0).some((a) => a.object === inHand);
  };

  test('costs {1} less for each creature with power 4 or greater you control', () => {
    // {2}{U} with two such creatures (the Battlecrier itself is one) costs {U}, which one Island pays; with one it does not.
    expect(canCast(setup(0, 0))).toBe(false);
    const g = setup(0, 1);
    g.act(0).cast(SPELL.name, { pay: true });
    settle(g);
    g.expect.zone(SPELL.name, 'graveyard');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test("not on another player's turn", () => {
    expect(canCast(setup(1, 2))).toBe(false);
    expect(canCast(setup(0, 2))).toBe(true);
  });
});

describe('Quilled Greatwurm', () => {
  const WURM = real('Quilled Greatwurm');
  const forests = Array.from({ length: 6 }, () => 'Forest');
  const setup = (bears: number, elves = 0) =>
    table([WURM, BEAR, ELF], (b) =>
      b
        .seat(0)
        .graveyard(WURM.name)
        .battlefield(BEAR.name, { counters: { '+1/+1': bears } })
        .battlefield(ELF.name, { counters: elves > 0 ? { '+1/+1': elves } : {} })
        .battlefield(...forests),
    );
  const offered = (g: ReturnType<typeof setup>) =>
    castable(g, 0).some((a) => a.object === g.state.seats[0]?.graveyard[0]);

  test('cannot be cast with fewer than six counters on your creatures', () => {
    expect(offered(setup(5))).toBe(false);
  });

  test('is cast from the graveyard by removing six counters and paying its cost', () => {
    const g = setup(4, 3);
    expect(offered(g)).toBe(true);
    const spell = g.act(0).cast(WURM.name);
    // Seven counters, six to come off: the caster picks.
    for (let i = 0; i < 12; i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'chooseOption') break;
      const first = d.options[0];
      if (first === undefined) throw new Error('no option');
      g.act(0).chooseOption(first);
    }
    if (g.state.pending?.kind === 'payMana') spell.pay();
    settle(g);
    g.expect.zone(WURM.name, 'battlefield');
    const left = Object.values(g.state.objects).reduce((n, o) => n + (o.counters['+1/+1'] ?? 0), 0);
    expect(left).toBe(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Nexus of Fate', () => {
  const NEXUS = real('Nexus of Fate');
  const COUNTER = synthetic({
    name: 'SYNTHETIC Counter',
    manaCost: '{U}',
    typeLine: 'Instant',
    oracleText: 'Counter target spell.',
  });
  const setup = () =>
    table([NEXUS, COUNTER], (b) =>
      b
        .seat(0)
        .hand(NEXUS.name)
        .battlefield(...Array.from({ length: 7 }, () => 'Island'))
        .seat(1)
        .hand(COUNTER.name)
        .battlefield('Island'),
    );
  const zones = (g: ReturnType<typeof setup>) => ({
    library: g.state.seats[0]?.library.length,
    graveyard: g.state.seats[0]?.graveyard.length,
  });

  test('gives an extra turn and is shuffled into the library as it resolves', () => {
    const g = setup();
    g.act(0).cast(NEXUS.name, { pay: true });
    settle(g);
    expect(zones(g)).toEqual({ library: 21, graveyard: 0 });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('countered, it is shuffled in too and there is no extra turn', () => {
    const g = setup();
    g.act(0).cast(NEXUS.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name).targets([NEXUS.name]).pay();
    settle(g);
    expect(zones(g)).toEqual({ library: 21, graveyard: 0 });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Semblance Anvil', () => {
  const ANVIL = real('Semblance Anvil');
  const RELIC = synthetic({
    name: 'SYNTHETIC Big Relic',
    manaCost: '{3}',
    typeLine: 'Artifact',
    oracleText: '',
  });
  const SPELL = synthetic({
    name: 'SYNTHETIC Lesson',
    manaCost: '{2}{U}',
    typeLine: 'Instant',
    oracleText: 'Draw two cards.',
  });

  const imprinted = (card: string) => {
    const g = table([ANVIL, RELIC, SPELL], (b) =>
      b
        .seat(0)
        .hand(ANVIL.name, card, RELIC.name, SPELL.name)
        .battlefield(...Array.from({ length: 4 }, () => 'Island')),
    );
    g.act(0).cast(ANVIL.name, { pay: true });
    g.passAll();
    for (let i = 0; i < 6; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'confirmOptional') g.act(d.seat).accept();
      else if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(`${card}[0]`);
      else break;
    }
    settle(g);
    expect(g.state.exile).toHaveLength(1);
    return g;
  };
  // The hand keeps the order it was given: the Big Relic, then the Lesson.
  const offered = (g: ReturnType<typeof imprinted>, index: 0 | 1) => {
    const card = g.state.seats[0]?.hand[index];
    return castable(g, 0).some((a) => a.object === card);
  };

  test('spells sharing a card type with the exiled card cost {2} less', () => {
    // One Island is left untapped: the {3} artifact costs {1}, the {2}{U} instant keeps its cost.
    const g = imprinted(RELIC.name);
    expect(offered(g, 0)).toBe(true);
    expect(offered(g, 1)).toBe(false);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('with an instant exiled, the artifact is not reduced and the instant is', () => {
    const g = imprinted(SPELL.name);
    expect(offered(g, 0)).toBe(false);
    expect(offered(g, 1)).toBe(true);
  });
});

describe('Dracogenesis', () => {
  const GENESIS = real('Dracogenesis');
  const DRAKE = creature('SYNTHETIC Wyvern', 'Creature — Dragon', '4', '4');
  const IMPULSE = synthetic({
    name: 'SYNTHETIC Impulse',
    manaCost: '{R}',
    typeLine: 'Sorcery',
    oracleText: 'Exile the top card of your library. You may play it this turn.',
  });
  const free = (g: ReturnType<typeof table>, id: string | undefined) =>
    getLegalActions(g.state, 0).some(
      (a) => a.kind === 'castSpell' && a.object === id && a.alternative === 'free',
    );

  test('a Dragon in hand is cast without paying; another creature is not', () => {
    const g = table([GENESIS, DRAKE, BEAR], (b) =>
      b.seat(0).hand(DRAKE.name, BEAR.name).battlefield(GENESIS.name),
    );
    const [dragon, bear] = g.state.seats[0]?.hand ?? [];
    expect(free(g, dragon)).toBe(true);
    expect(free(g, bear)).toBe(false);
    g.act(0).cast(DRAKE.name, { alternative: 'free' });
    settle(g);
    g.expect.zone(DRAKE.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a Dragon exiled with a permission to play it is free too', () => {
    const g = table([GENESIS, DRAKE, IMPULSE], (b) =>
      b.seat(0).library(DRAKE.name).hand(IMPULSE.name).battlefield(GENESIS.name, 'Mountain'),
    );
    g.act(0).cast(IMPULSE.name, { pay: true });
    settle(g);
    const exiled = g.state.exile[0];
    expect(free(g, exiled)).toBe(true);
    g.act(0).cast(DRAKE.name, { alternative: 'free' });
    settle(g);
    g.expect.zone(DRAKE.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('not for another player', () => {
    const g = table(
      [GENESIS, DRAKE],
      (b) => b.seat(0).battlefield(GENESIS.name).seat(1).hand(DRAKE.name),
      3,
      1,
    );
    const theirs = g.state.seats[1]?.hand[0];
    expect(
      getLegalActions(g.state, 1).some((a) => a.kind === 'castSpell' && a.object === theirs),
    ).toBe(false);
  });
});

describe('Bruenor Battlehammer', () => {
  const BRUENOR = real('Bruenor Battlehammer');
  const AXE = synthetic({
    name: 'SYNTHETIC Axe',
    manaCost: '{1}',
    typeLine: 'Artifact — Equipment',
    oracleText: 'Equipped creature gets +1/+0.\nEquip {3}',
  });

  test('creatures get +2/+0 for each Equipment attached, and the first equip each turn is free', () => {
    const g = table([BRUENOR, AXE, BEAR], (b) =>
      b.seat(0).battlefield(BRUENOR.name, BEAR.name, AXE.name, `${AXE.name}`),
    );
    g.expect.pt(BEAR.name, 2, 2);
    g.act(0).activate(`${AXE.name}[0]`, { targets: [BEAR.name], pay: true });
    settle(g);
    // +1/+0 of the Equipment and +2/+0 of Bruenor.
    g.expect.pt(BEAR.name, 5, 2);
    // The second equip of the turn has its cost: with no mana it is not offered.
    const second = getLegalActions(g.state, 0).filter((a) => a.kind === 'activateAbility');
    expect(second).toEqual([]);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('two Equipment give +4/+0 besides their own bonus', () => {
    const g = table([BRUENOR, AXE, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(
          BRUENOR.name,
          BEAR.name,
          AXE.name,
          AXE.name,
          ...Array.from({ length: 3 }, () => 'Plains'),
        ),
    );
    g.act(0).activate(`${AXE.name}[0]`, { targets: [BEAR.name], pay: true });
    settle(g);
    g.act(0).activate(`${AXE.name}[1]`, { targets: [BEAR.name], pay: true });
    settle(g);
    g.expect.pt(BEAR.name, 8, 2);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Fighter Class', () => {
  const FIGHTER = real('Fighter Class');
  const BLADE = synthetic({
    name: 'SYNTHETIC Blade',
    manaCost: '{1}',
    typeLine: 'Artifact — Equipment',
    oracleText: 'Equip {3}',
  });

  test('level 2 makes each equip cost {2} less, and two of them add up', () => {
    const g = table([FIGHTER, BLADE, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(FIGHTER.name, { level: 2 })
        .battlefield(BEAR.name, BLADE.name, 'Plains'),
    );
    g.act(0).activate(BLADE.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(
      g.state.battlefield.filter((id) => g.state.objects[id]?.attachedTo !== null),
    ).toHaveLength(1);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('level 1 has no reduction', () => {
    const g = table([FIGHTER, BLADE, BEAR], (b) =>
      b.seat(0).battlefield(FIGHTER.name, BEAR.name, BLADE.name, 'Plains'),
    );
    // Equip {3} with one Plains: not offered.
    const blade = g.state.battlefield[2];
    const equips = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'activateAbility' && a.source === blade,
    );
    expect(equips).toEqual([]);
  });

  test('level 3: the attacked player must block the attacker with the chosen creature', () => {
    const g = table([FIGHTER, BEAR, ELF], (b) =>
      b
        .seat(0)
        .battlefield(FIGHTER.name, { level: 3 })
        .battlefield(BEAR.name)
        .seat(1)
        .battlefield(ELF.name),
    );
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(BEAR.name, { player: 1 });
    g.act(0).chooseTargets(ELF.name);
    settle(g);
    g.advanceTo('declareBlockers');
    expect(() => g.act(1).declareBlockers([])).toThrow();
    g.act(1).declareBlockers([{ blocker: ELF.name, attacker: BEAR.name }]);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Dragonfire Blade', () => {
  const BLADE = real('Dragonfire Blade');
  const GOLD = synthetic({
    name: 'SYNTHETIC Gold',
    manaCost: '{G}{W}',
    typeLine: 'Creature — Elemental',
    oracleText: '',
    power: '2',
    toughness: '2',
  });
  const BOLT = synthetic({
    name: 'SYNTHETIC Bolt',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: '~ deals 3 damage to any target.',
  });
  const PAIR = synthetic({
    name: 'SYNTHETIC Pair',
    manaCost: '{B}{R}',
    typeLine: 'Instant',
    oracleText: 'Destroy target creature.',
  });

  test('equip costs {1} less for each color of the creature', () => {
    const g = table([BLADE, GOLD], (b) =>
      b.seat(0).battlefield(BLADE.name, GOLD.name, 'Plains', 'Plains'),
    );
    g.act(0).activate(BLADE.name, { targets: [GOLD.name], pay: true });
    settle(g);
    g.expect.pt(GOLD.name, 4, 4);
  });

  test('a colorless creature pays in full', () => {
    const rock = synthetic({
      name: 'SYNTHETIC Rock',
      manaCost: '{2}',
      typeLine: 'Artifact Creature — Golem',
      oracleText: '',
      power: '2',
      toughness: '2',
    });
    const g = table([BLADE, rock], (b) =>
      b.seat(0).battlefield(BLADE.name, rock.name, 'Plains', 'Plains', 'Plains'),
    );
    const blade = g.state.battlefield[0];
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'activateAbility' && a.source === blade),
    ).toEqual([]);
  });

  const aimedAtBear = () =>
    table([BLADE, BEAR, BOLT, PAIR], (b) =>
      b
        .seat(0)
        .battlefield(BEAR.name)
        .battlefield(BLADE.name, { attachedTo: BEAR.name })
        .seat(1)
        .hand(BOLT.name, PAIR.name)
        .battlefield('Mountain', 'Mountain', 'Swamp'),
    );

  test('a monocolored opponent spell cannot target the creature', () => {
    const g = aimedAtBear();
    g.act(0).pass();
    expect(() => g.act(1).cast(BOLT.name).targets([BEAR.name])).toThrow();
  });

  test('a two-colored opponent spell can', () => {
    const g = aimedAtBear();
    g.act(0).pass();
    g.act(1).cast(PAIR.name).targets([BEAR.name]).pay();
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard');
  });
});

describe('Delay', () => {
  const DELAY = real('Delay');

  test('counters the spell, exiles it with three time counters, and it comes back with haste', () => {
    const g = table([DELAY, BEAR], (b) =>
      b
        .seat(0)
        .hand(BEAR.name)
        .battlefield('Forest', 'Forest')
        .seat(1)
        .hand(DELAY.name)
        .battlefield('Island', 'Island'),
    );
    g.act(0).cast(BEAR.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(DELAY.name).targets([BEAR.name]).pay();
    g.passAll();
    g.expect.zone(BEAR.name, 'exile');
    const bear = () => g.state.exile.map((id) => g.state.objects[id]).find((o) => o !== undefined);
    expect(bear()?.counters).toEqual({ time: 3 });
    // Seat 0's upkeeps are turns 6, 9 and 12: a time counter goes each time, and the last lets it be cast free.
    while (g.state.turn.number < 12) {
      g.advanceTo('upkeep', { turn: 'next' });
      if (g.state.turn.number < 12) g.passAll();
    }
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const back = g.state.battlefield.find((id) => g.state.objects[id]?.alt === 'suspend');
    expect(back).toBeDefined();
    g.expect.derived(BEAR.name, { keywords: ['haste'] });
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Invert Polarity', () => {
  const POLARITY = real('Invert Polarity');
  const BOLT = synthetic({
    name: 'SYNTHETIC Bolt',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: '~ deals 3 damage to any target.',
  });

  // The same seed flips the same side for both calls, so exactly one of them wins the flip.
  test.each(['Heads', 'Tails'])('calling %s takes the spell or counters it', (call) => {
    const g = table([POLARITY, BOLT], (b) =>
      b
        .seat(0)
        .hand(POLARITY.name)
        .battlefield('Island', 'Island', 'Mountain')
        .seat(1)
        .hand(BOLT.name)
        .battlefield('Mountain'),
    );
    g.act(0).pass();
    g.act(1)
      .cast(BOLT.name)
      .targets([{ player: 0 }])
      .pay();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(POLARITY.name).targets([BOLT.name]).pay();
    g.passAll();
    g.act(0).chooseOption(call);
    const won = g.state.pending?.kind === 'targets';
    if (won) {
      g.act(0).chooseTargets({ player: 2 });
      g.passAll();
      expect(g.state.seats[2]?.life).toBe(37);
      expect(g.state.seats[0]?.life).toBe(40);
    } else {
      g.passAll();
      expect(g.state.seats.map((s) => s.life)).toEqual([40, 40, 40]);
    }
    g.expect.zone(BOLT.name, 'graveyard');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Emrakul, the World Anew', () => {
  const EMRAKUL = real('Emrakul, the World Anew');
  const WASTES = synthetic({
    name: 'SYNTHETIC Wastes',
    typeLine: 'Land',
    oracleText: '{T}: Add {C}.',
  });
  const BOLT = synthetic({
    name: 'SYNTHETIC Bolt',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: '~ deals 3 damage to any target.',
  });
  const RUMMAGE = synthetic({
    name: 'SYNTHETIC Rummage',
    manaCost: '{R}',
    typeLine: 'Sorcery',
    oracleText: 'Discard a card.',
  });
  const ALTAR = synthetic({
    name: 'SYNTHETIC Altar',
    manaCost: '{1}',
    typeLine: 'Artifact',
    oracleText: 'Sacrifice a creature: Draw a card.',
  });
  const lands = (n: number) => Array.from({ length: n }, () => WASTES.name);

  test('casting it takes every creature of the target player, and leaving sacrifices them', () => {
    const g = table([EMRAKUL, WASTES, BEAR, ELF, ALTAR], (b) =>
      b
        .seat(0)
        .hand(EMRAKUL.name)
        .battlefield(ALTAR.name, ...lands(12))
        .seat(1)
        .battlefield(BEAR.name)
        .seat(2)
        .battlefield(ELF.name),
    );
    // The Bear (seat 1) is taken and then sacrificed with the rest; the Elf (seat 2) is neither.
    g.act(0).cast(EMRAKUL.name, { pay: true });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    // Sacrificing Emrakul makes it leave: every creature its controller has goes, the stolen one too.
    g.act(0).activate(ALTAR.name);
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(EMRAKUL.name);
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard');
    g.expect.zone(ELF.name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a spell cannot target it', () => {
    const g = table([EMRAKUL, BOLT], (b) =>
      b.seat(0).battlefield(EMRAKUL.name).seat(1).hand(BOLT.name).battlefield('Mountain'),
    );
    g.act(0).pass();
    expect(() => g.act(1).cast(BOLT.name).targets([EMRAKUL.name])).toThrow();
  });

  test('madness: discarded, it may be cast for six colorless mana', () => {
    const g = table([EMRAKUL, WASTES, RUMMAGE], (b) =>
      b
        .seat(0)
        .hand(RUMMAGE.name, EMRAKUL.name)
        .battlefield('Mountain', ...lands(6)),
    );
    g.act(0).cast(RUMMAGE.name, { pay: true });
    g.passAll();
    g.expect.zone(EMRAKUL.name, 'exile');
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.zone(EMRAKUL.name, 'battlefield');
  });
});

describe('Thrumming Stone', () => {
  const STONE = real('Thrumming Stone');

  test('casting a spell may reveal four and cast every card of the same name, the rest going under', () => {
    const g = table([STONE, BEAR, ELF], (b) =>
      b
        .seat(0)
        .hand(BEAR.name)
        .battlefield(STONE.name, 'Forest', 'Forest')
        .library(BEAR.name, ELF.name, BEAR.name, ELF.name),
    );
    g.act(0).cast(BEAR.name, { pay: true });
    g.passAll();
    const revealed = g.state.seats[0]?.library.slice(0, 4) ?? [];
    g.act(0).accept();
    // CR 702.60a: every answer the computer players are offered is accepted, and only the two Bears can be cast.
    const offered = getLegalActions(g.state, 0);
    expect(offered.filter((o) => o.kind === 'chooseCards' && o.objects.length === 1)).toHaveLength(
      2,
    );
    for (const answer of offered) expect(applyAction(g.state, 0, answer).ok).toBe(true);
    // Both Bears among the four are cast, one question after the other.
    g.act(0).choose({ kind: 'chooseCards', objects: revealed.slice(0, 1) });
    g.act(0).choose({ kind: 'chooseCards', objects: revealed.slice(2, 3) });
    // Each Bear cast that way ripples too; the two Elves left are put on the bottom in the order the player chooses.
    for (let step = 0; step < 12; step += 1) {
      const pending = g.state.pending;
      if (pending?.kind === 'confirmOptional') g.act(0).accept();
      else if (pending?.kind === 'arrangeCards') {
        g.act(0).choose({ kind: 'arrangeCards', top: [], other: [...pending.cards] });
      } else if (pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
      else if (g.state.stack.length > 0) g.passAll();
    }
    expect(g.state.stack).toEqual([]);
    expect(g.state.battlefield).toHaveLength(6);
    const bottom = g.state.seats[0]?.library.slice(-4) ?? [];
    expect(bottom).toHaveLength(4);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
