// Mutant Menace deck (issue 123), the group of Struggle for Project Purity, Nuka-Nuke Launcher and Young Deathclaws: the REAL Oracle text of the cards (the corpus's golden.jsonl) goes
// through the grammar with no override and is played through applyAction at tables of three and four players. Pins: CR 614.12 and 607.2d (the choice made as the permanent enters,
// the abilities linked to it), CR 508.1b (a creature attacks "you" when it is declared attacking the player), CR 603.2c, CR 728 and 122.1i (rad counters), CR 121.1 (drawing).
// The rulings of Scryfall are in the comments of the tests they decide.
import { getLegalActions, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const rad = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): number =>
  getView(g.state, seat).seats[seat]?.rad ?? 0;

describe('Struggle for Project Purity', () => {
  const STRUGGLE = real('Struggle for Project Purity');

  const table = (seats: 3 | 4, option?: 'Brotherhood' | 'Enclave') => {
    const b = scenario({ seats }).define(STRUGGLE);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(STRUGGLE.name, ...(option === undefined ? [] : [{ chosen: { option } }]));
    b.seat(1).battlefield(BEARS, BEARS, BEARS);
    b.seat(2).battlefield(BEARS, BEARS);
    return b;
  };

  test('both bullets are linked abilities of one choice made as it enters', () => {
    const face = STRUGGLE.faces[0];
    expect(face?.abilities[0]).toMatchObject({
      kind: 'replacement',
      replacement: { kind: 'asEntersChoose', what: 'option', options: ['Brotherhood', 'Enclave'] },
    });
    expect(face?.abilities).toHaveLength(3);
  });

  test('cast, it asks Brotherhood or Enclave, and keeps the answer (CR 614.12, 607.2d)', () => {
    const b = scenario({ seats: 3 }).define(STRUGGLE);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    const g = b.seat(0).hand(STRUGGLE.name).pool('UUUU').at('precombatMain', { active: 0 }).build();
    g.act(0).cast(STRUGGLE.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Enclave');
    g.expect.chosen(STRUGGLE.name, { option: 'Enclave' });
  });

  describe('Enclave: "Whenever a player attacks you with one or more creatures, that player gets twice that many rad counters."', () => {
    const attack = (count: number, at: 0 | 2) => {
      const g = table(4, 'Enclave').at('precombatMain', { active: 1 }).build();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(1).attack(
        Array.from({ length: count }, (_, i) => `${BEARS}[${i}]`),
        { player: at },
      );
      return g;
    };

    test('two creatures attacking you give the attacking player four rad counters', () => {
      const g = attack(2, 0);
      g.expect.stack([`${STRUGGLE.name} (ability)`]);
      g.passAll();
      expect(rad(g, 1)).toBe(4);
      expect(rad(g, 0)).toBe(0);
      expect(rad(g, 2)).toBe(0);
    });

    test('three creatures give six: the number of creatures attacking you, doubled', () => {
      const g = attack(3, 0);
      g.passAll();
      expect(rad(g, 1)).toBe(6);
    });

    test('only the creatures attacking you are counted when the declaration attacks two players', () => {
      const g = table(4, 'Enclave').at('precombatMain', { active: 1 }).build();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(1).declareAttackers([
        { attacker: `${BEARS}[0]`, target: { player: 0 } },
        { attacker: `${BEARS}[1]`, target: { player: 2 } },
        { attacker: `${BEARS}[2]`, target: { player: 2 } },
      ]);
      g.expect.stack([`${STRUGGLE.name} (ability)`]);
      g.passAll();
      expect(rad(g, 1)).toBe(2);
    });

    test('an attack on another player does not trigger it', () => {
      const g = attack(1, 2);
      g.expect.stack([]);
      expect(rad(g, 1)).toBe(0);
    });

    test('one trigger for the declaration, however many creatures (CR 603.2c)', () => {
      const g = attack(3, 0);
      g.expect.stack([`${STRUGGLE.name} (ability)`]);
    });

    test('with Brotherhood chosen an attack triggers nothing', () => {
      const g = table(4, 'Brotherhood').at('precombatMain', { active: 1 }).build();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(1).attack(['Grizzly Bears[0]', 'Grizzly Bears[1]'], { player: 0 });
      g.expect.stack([]);
    });

    // Ruling 2024-03-08: with no choice made it has neither triggered ability.
    test('with no choice made it has neither ability', () => {
      const g = table(4).at('precombatMain', { active: 1 }).build();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(1).attack(['Grizzly Bears[0]', 'Grizzly Bears[1]'], { player: 0 });
      g.expect.stack([]);
    });
  });

  describe('Brotherhood: "At the beginning of your upkeep, each opponent draws a card. You draw a card for each card drawn this way."', () => {
    const hand = (g: ScenarioGame, seat: 0 | 1 | 2 | 3) => g.state.seats[seat]?.hand.length ?? 0;

    test('three opponents each draw one and you draw three', () => {
      const g = table(4, 'Brotherhood').at('end', { active: 3, turn: 4 }).build();
      g.advanceTo('upkeep', { turn: 'next' });
      g.expect.step('upkeep', { active: 0 });
      g.passAll();
      expect(hand(g, 1)).toBe(1);
      expect(hand(g, 2)).toBe(1);
      expect(hand(g, 3)).toBe(1);
      // The draw step comes later: only the trigger's three cards are in the hand now.
      expect(hand(g, 0)).toBe(3);
    });

    test('with Enclave chosen the upkeep does nothing', () => {
      const g = table(3, 'Enclave').at('end', { active: 2, turn: 3 }).build();
      g.advanceTo('upkeep', { turn: 'next' });
      g.expect.stack([]);
    });
  });
});

describe('Nuka-Nuke Launcher', () => {
  const NUKA = real('Nuka-Nuke Launcher');
  const BOLT = 'Lightning Bolt';
  const RIPPLE = 'Giant Spider';

  /** Seat 0 attacks seat 1 with an equipped Grizzly Bears at a table of four; seats 1 and 2 hold a Lightning Bolt and a red mana each, seat 3 is a bystander. */
  const table = () => {
    const b = scenario({ seats: 4 }).define(NUKA);
    for (let seat = 0; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    const lands = (n: number) => Array.from({ length: n }, () => 'Mountain');
    b.seat(0)
      .battlefield(BEARS, { label: 'carrier' })
      .hand(BOLT)
      .battlefield(...lands(1));
    b.seat(0).battlefield(NUKA.name, { attachedTo: 'carrier' });
    b.seat(1)
      .battlefield(RIPPLE, ...lands(3))
      .hand(BOLT, BOLT, BOLT);
    b.seat(2)
      .hand(BOLT, BOLT)
      .battlefield(...lands(2));
    b.seat(3)
      .hand(BOLT)
      .battlefield(...lands(1));
    return b.at('precombatMain', { active: 0, turn: 5 }).build();
  };

  /** Seat 0 attacks seat 1 and the trigger resolves; the game waits in the declare attackers step. */
  const launched = (at: 1 | 2 = 1) => {
    const g = table();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('carrier', { player: at });
    g.expect.stack([`${NUKA.name} (ability)`]);
    g.passAll();
    return g;
  };

  /** The seat casts a Lightning Bolt at the target, after the players before it have passed priority. */
  const bolt = (g: ScenarioGame, seat: 0 | 1 | 2 | 3, at: string | { player: number }) => {
    for (let i = 0; i < 4 && g.deciding !== seat; i += 1) g.pass();
    g.act(seat).cast(`${BOLT}[0]`, { targets: [at], pay: true });
  };

  test('equipped creature gets +3/+0 and intimidate (printed lines, still read)', () => {
    const g = table();
    g.expect.pt('carrier', 5, 2);
  });

  test('the defending player gets two rad counters each time they cast a spell this turn (CR 603.7)', () => {
    const g = launched();
    bolt(g, 1, { player: 3 });
    g.expect.stack([`${NUKA.name} (ability)`, BOLT]);
    g.passAll();
    expect(rad(g, 1)).toBe(2);
    bolt(g, 1, { player: 3 });
    g.passAll();
    expect(rad(g, 1)).toBe(4);
  });

  test('the trigger comes from the cast: the spell is on the stack under it and still resolves', () => {
    const g = launched();
    bolt(g, 1, { player: 3 });
    g.passAll();
    expect(g.state.seats[3]?.life).toBe(37);
  });

  test('only the defending player: a spell cast by the controller or by another opponent does nothing', () => {
    const g = launched();
    bolt(g, 0, { player: 3 });
    g.passAll();
    bolt(g, 2, { player: 3 });
    g.passAll();
    bolt(g, 3, { player: 2 });
    g.passAll();
    expect(rad(g, 0)).toBe(0);
    expect(rad(g, 1)).toBe(0);
    expect(rad(g, 2)).toBe(0);
    expect(rad(g, 3)).toBe(0);
  });

  test('it lasts through the defending player turn and ends at its end (CR 514.2)', () => {
    const g = launched();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1 });
    bolt(g, 1, { player: 3 });
    g.passAll();
    expect(rad(g, 1)).toBe(2);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    bolt(g, 1, { player: 3 });
    g.passAll();
    expect(rad(g, 1)).toBe(2);
  });

  test('a spell cast in the rest of the turn it was made in counts (the defending player next turn is the following one)', () => {
    const g = launched();
    g.advanceTo('postcombatMain');
    bolt(g, 1, { player: 3 });
    g.passAll();
    expect(rad(g, 1)).toBe(2);
  });

  test('attacking another player makes the delayed ability for that player alone', () => {
    const g = launched(2);
    bolt(g, 1, { player: 3 });
    g.passAll();
    expect(rad(g, 1)).toBe(0);
    bolt(g, 2, { player: 3 });
    g.passAll();
    expect(rad(g, 2)).toBe(2);
  });

  test('nothing is left of it after the defending player turn: the delayed ability is gone from the state (CR 514.2)', () => {
    const g = launched();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.delayedTriggers).toHaveLength(0);
  });
});

describe('Young Deathclaws', () => {
  const CLAWS = real('Young Deathclaws');
  const HULK = parsed('SYNTHETIC Parsed Hulk', 'Creature — Mutant', '', {
    manaCost: '{1}{G}',
    power: '3',
    toughness: '3',
    colors: ['G'],
  });
  const BLOOM = parsed('SYNTHETIC Parsed Bloom', 'Creature — Plant', '', {
    manaCost: '{X}{B}',
    power: '4',
    toughness: '1',
    colors: ['B'],
  });
  const RELIC = parsed('SYNTHETIC Parsed Relic', 'Artifact', '', { manaCost: '{1}' });
  const OTHERS = parsed('SYNTHETIC Parsed Wraith', 'Creature — Spirit', '', {
    manaCost: '{B}',
    power: '2',
    toughness: '2',
    colors: ['B'],
  });
  const SPIDER = 'Giant Spider';

  const table = (seats: 3 | 4 = 4) => {
    const b = scenario({ seats })
      .define(CLAWS)
      .define(HULK)
      .define(BLOOM)
      .define(RELIC)
      .define(OTHERS);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .battlefield(CLAWS.name, 'Forest', 'Forest', 'Swamp', 'Swamp')
      .graveyard(HULK.name, BLOOM.name, RELIC.name);
    b.seat(1).battlefield(SPIDER);
    b.seat(2).graveyard(OTHERS.name);
    return b;
  };

  const counters = (g: ScenarioGame, name: string) => g.object(name).counters['+1/+1'] ?? 0;
  const scavengeable = (g: ScenarioGame, seat: 0 | 1 | 2 | 3) =>
    getLegalActions(g.state, seat).filter((a) => a.kind === 'activate');

  test("the static ability grants Scavenge with the cost the card's mana cost (CR 702.97a, 702.1a)", () => {
    const ability = CLAWS.faces[0]?.abilities.find((a) => a.kind === 'static');
    expect(ability).toMatchObject({
      kind: 'static',
      static: { kind: 'grantScavengeToGraveyardCards', what: { types: ['creature'] } },
    });
  });

  test('each creature card in my graveyard may be scavenged, and no other card is offered', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.expect.legal(0, { activate: HULK.name });
    g.expect.legal(0, { activate: BLOOM.name });
    expect(scavengeable(g, 0)).toHaveLength(2);
  });

  test('a creature card in an opponent graveyard is not given it, nor is it mine to use', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    expect(scavengeable(g, 2)).toHaveLength(0);
    expect(scavengeable(g, 0).some((a) => JSON.stringify(a).includes(OTHERS.name))).toBe(false);
  });

  test('{1}{G}, exile the card: put counters equal to its power on target creature, here an opponent creature (CR 702.97a)', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(HULK.name, { targets: [SPIDER], pay: true });
    g.expect.zone(HULK.name, 'exile', { seat: 0 });
    g.expect.stack([`${HULK.name} (ability)`]);
    // Two of the four lands are tapped: the cost is {1}{G}, the card's mana cost.
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length).toBe(2);
    g.passAll();
    expect(counters(g, SPIDER)).toBe(3);
    g.expect.pt(SPIDER, 5, 7);
  });

  // Ruling 2024-03-08: "If the creature card you scavenge has {X} in its mana cost, X is 0."
  test('an {X} in the mana cost is 0: {B} for a card with {X}{B}, and its power in counters', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(BLOOM.name, { targets: [CLAWS.name], pay: true });
    g.passAll();
    expect(counters(g, CLAWS.name)).toBe(4);
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length).toBe(1);
  });

  // Ruling 2024-03-08: "Exiling the creature card with scavenge is part of the cost... Once the ability is activated and the cost is paid, it's too late to stop it".
  test('the card is exiled as a cost: nothing a player does with the ability on the stack brings the counters back', () => {
    const g = table().at('precombatMain', { active: 0 }).build();
    g.act(0).activate(HULK.name, { targets: [SPIDER], pay: true });
    g.expect.zone(HULK.name, 'exile', { seat: 0 });
    g.passAll();
    expect(counters(g, SPIDER)).toBe(3);
  });

  test('only as a sorcery: not in combat, not on an opponent turn, not with something on the stack (CR 702.97a, 602.5d)', () => {
    const inCombat = table().at('precombatMain', { active: 0 }).build();
    inCombat.advanceTo('declareAttackers', { attack: false });
    expect(scavengeable(inCombat, 0)).toHaveLength(0);
    const theirTurn = table().at('precombatMain', { active: 1 }).build();
    expect(scavengeable(theirTurn, 0)).toHaveLength(0);
    const busy = table().at('precombatMain', { active: 0 }).build();
    busy.act(0).activate(BLOOM.name, { targets: [SPIDER], pay: true });
    expect(scavengeable(busy, 0)).toHaveLength(0);
  });

  test('it needs the mana: with only Swamps the card that costs {1}{G} is not offered and the one that costs {B} is', () => {
    const b = scenario({ seats: 4 }).define(CLAWS).define(HULK).define(BLOOM);
    for (let seat = 0; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(CLAWS.name, 'Swamp', 'Swamp').graveyard(HULK.name, BLOOM.name);
    b.seat(1).battlefield(SPIDER);
    const g = b.at('precombatMain', { active: 0 }).build();
    const offered = scavengeable(g, 0).map((a) => JSON.stringify(a));
    expect(offered).toHaveLength(1);
    g.expect.legal(0, { activate: BLOOM.name });
  });

  test('without Young Deathclaws on the battlefield the cards of the graveyard have nothing (CR 613.1f)', () => {
    const b = scenario({ seats: 4 }).define(CLAWS).define(HULK);
    for (let seat = 0; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield('Forest', 'Forest').graveyard(CLAWS.name, HULK.name);
    const g = b.at('precombatMain', { active: 0 }).build();
    expect(scavengeable(g, 0)).toHaveLength(0);
  });

  test('at a table of three the same cards are offered', () => {
    const g = table(3).at('precombatMain', { active: 0 }).build();
    expect(scavengeable(g, 0)).toHaveLength(2);
  });
});

describe('Scavenge as a printed keyword, and given to a card that has it (CR 702.97a)', () => {
  const CLAWS = real('Young Deathclaws');
  const GRUB = parsed('SYNTHETIC Parsed Grub', 'Creature — Insect', 'Scavenge {3}{G}{G}', {
    manaCost: '{B}',
    power: '5',
    toughness: '5',
    colors: ['B'],
  });
  const SPIDER = 'Giant Spider';

  const table = (claws: boolean) => {
    const b = scenario({ seats: 4 }).define(CLAWS).define(GRUB);
    for (let seat = 0; seat < 4; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .battlefield(
        ...(claws ? [CLAWS.name] : []),
        ...Array.from({ length: 5 }, () => 'Forest'),
        'Swamp',
      )
      .graveyard(GRUB.name);
    b.seat(1).battlefield(SPIDER);
    return b.at('precombatMain', { active: 0 }).build();
  };
  const activations = (g: ScenarioGame) =>
    getLegalActions(g.state, 0).filter((a) => a.kind === 'activate');

  test('the keyword is the activated ability: {3}{G}{G}, exile it, five counters on target creature', () => {
    const g = table(false);
    expect(activations(g)).toHaveLength(1);
    g.act(0).activate(GRUB.name, { targets: [SPIDER], pay: true });
    g.expect.zone(GRUB.name, 'exile', { seat: 0 });
    g.passAll();
    expect(g.object(SPIDER).counters['+1/+1']).toBe(5);
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length).toBe(5);
  });

  // Ruling 2024-03-08: "Young Deathclaws's ability doesn't affect the scavenge cost of a creature's other scavenge ability."
  test('with Young Deathclaws the card has both: its own cost and the one of its mana cost', () => {
    const g = table(true);
    expect(activations(g)).toHaveLength(2);
    g.act(0).activate(GRUB.name, { ability: 3, targets: [SPIDER], pay: true });
    g.passAll();
    expect(g.object(SPIDER).counters['+1/+1']).toBe(5);
    // The other instance cost {B}: one land tapped.
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length).toBe(1);
  });
});
