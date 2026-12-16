// The Upgrades Unleashed deck, "modified" group: the REAL Oracle text of Orochi Merge-Keeper, One with the Kami, Akki Battle Squad and Kosei, Penitent Warlord (the corpus's golden.jsonl)
// goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the
// engine runs. The Auras, Equipment and creatures around them are SYNTHETIC cards or engine fixtures. Pins: CR 700.9 (modified: a counter, an Equipment, or an Aura its controller controls),
// CR 303.4 and 301.5 (enchanted, equipped), CR 611.3a and 613.8 (an "as long as" condition), CR 603.10a (a dies trigger looks back in time), CR 603.2c, CR 500.8 (additional phases),
// CR 508.1 (an attack triggers), CR 120.3 (damage), CR 102.2 (opponents of a multiplayer game).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const OROCHI = real('Orochi Merge-Keeper');
const KAMI = real('One with the Kami');
const AKKI = real('Akki Battle Squad');
const KOSEI = real('Kosei, Penitent Warlord');

const BEARS = 'Grizzly Bears'; // 2/2
const MURDER = 'Murder';
const FILLER = Array.from({ length: 14 }, () => 'Island');

const AURA = parsed('SYNTHETIC Plain Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{1}',
});
const EQUIPMENT = parsed('SYNTHETIC Plain Equipment', 'Artifact — Equipment', 'Equip {1}', {
  manaCost: '{1}',
});
const WRATH = parsed('SYNTHETIC Test Wrath', 'Sorcery', 'Destroy all creatures.', {
  manaCost: '{4}',
});

function table(seats: 2 | 3 | 4) {
  const b = scenario({ seats });
  for (const card of [OROCHI, KAMI, AKKI, KOSEI, AURA, EQUIPMENT, WRATH]) b.define(card);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  return b;
}

const life = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.life ?? -1;
const hand = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.hand.length ?? -1;
const spirits = (g: ScenarioGame, seat: number) =>
  g.find({ name: 'Spirit', zone: 'battlefield', seat }).length;

describe('the real cards are supported and valid', () => {
  test.each([OROCHI, KAMI, AKKI, KOSEI])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('what the grammar writes for the real text', () => {
  test('Orochi Merge-Keeper: a mana ability granted to itself while it is modified', () => {
    expect(OROCHI.faces[0]?.abilities[1]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'this' },
        ability: { kind: 'mana', production: { kind: 'fixed', mana: ['G', 'G'] } },
      },
      condition: { kind: 'thisMatches', filter: { modified: true } },
    });
  });

  test('One with the Kami: one dies trigger for either subject, the power of whatever died', () => {
    expect(KAMI.faces[0]?.abilities[2]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'dies',
        what: {
          anyOf: [
            { types: ['creature'], hostOfSource: true },
            { types: ['creature'], controller: 'you', modified: true },
          ],
        },
      },
      effect: { kind: 'createToken', count: { kind: 'powerOf', of: { kind: 'triggerSubject' } } },
    });
  });

  test('Akki Battle Squad: a batch trigger, once each turn, untap, then an extra combat', () => {
    expect(AKKI.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'you', atLeast: 1, what: { modified: true } },
      oncePerTurn: true,
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'untap',
            objects: { kind: 'each', filter: { controller: 'you', modified: true } },
          },
          { kind: 'extraCombat' },
        ],
      },
    });
  });

  test('Kosei: an and of an Aura, an Equipment and a counter on it, for a granted trigger', () => {
    expect(KOSEI.faces[0]?.abilities[0]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'this' },
        ability: {
          kind: 'triggered',
          trigger: { kind: 'dealsCombatDamage', to: 'opponent' },
          effect: {
            kind: 'sequence',
            effects: [{ kind: 'draw' }, { kind: 'dealDamage', to: { kind: 'eachOtherOpponent' } }],
          },
        },
      },
      condition: {
        kind: 'and',
        terms: [
          { kind: 'amountIs', amount: { filter: { subtypes: ['Aura'] } } },
          { kind: 'amountIs', amount: { filter: { subtypes: ['Equipment'] } } },
          { kind: 'thisMatches', filter: { hasCounter: true } },
        ],
      },
    });
  });
});

describe('Orochi Merge-Keeper: "As long as this creature is modified, it has {T}: Add {G}{G}." (CR 700.9, 611.3a)', () => {
  /** Whether the second mana ability (the one the static ability grants, index 2 among the derived abilities) can be activated now. */
  const grantedLegal = (g: ScenarioGame) =>
    g
      .legalActions(0)
      .some(
        (a) =>
          a.kind === 'activateAbility' && a.source === g.id(OROCHI.name) && a.abilityIndex === 2,
      );
  const G = (g: ScenarioGame, n: number) =>
    expect(g.state.seats[0]?.manaPool.filter((m) => m.color === 'G').length).toBe(n);

  test('unmodified: only the printed ability, one G; the granted one is not there', () => {
    const g = table(2).seat(0).battlefield(OROCHI.name).at('precombatMain', { active: 0 }).build();
    expect(grantedLegal(g)).toBe(false);
    g.act(0).tapForMana(OROCHI.name);
    G(g, 1);
  });

  test('with a counter on it: the second ability adds GG', () => {
    const g = table(2)
      .seat(0)
      .battlefield(OROCHI.name, { counters: { '+1/+1': 1 } })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana(OROCHI.name, { ability: 2 });
    G(g, 2);
  });

  test('with an Aura you control: modified', () => {
    const g = table(2)
      .seat(0)
      .battlefield(OROCHI.name, { label: 'orochi' })
      .battlefield(AURA.name, { attachedTo: 'orochi' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana('orochi', { ability: 2 });
    G(g, 2);
  });

  test('with an Equipment: modified', () => {
    const g = table(2)
      .seat(0)
      .battlefield(OROCHI.name, { label: 'orochi' })
      .battlefield(EQUIPMENT.name, { attachedTo: 'orochi' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana('orochi', { ability: 2 });
    G(g, 2);
  });

  test('with an Aura an opponent controls: not modified (CR 700.9)', () => {
    const g = table(3)
      .seat(0)
      .battlefield(OROCHI.name, { label: 'orochi' })
      .seat(1)
      .battlefield(AURA.name, { attachedTo: 'orochi' })
      .at('precombatMain', { active: 0 })
      .build();
    expect(grantedLegal(g)).toBe(false);
    g.act(0).tapForMana('orochi');
    G(g, 1);
  });
});

describe('Orochi Merge-Keeper is not read for near misses', () => {
  const status = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near Miss',
        typeLine: 'Creature — Snake',
        oracleText: text,
        power: '1',
        toughness: '1',
      }),
    ).support.status;

  test.each([
    'As long as this creature is modified, it has "{T}: Add {G}{G}" and flying.',
    'As long as another creature is modified, it has "{T}: Add {G}{G}."',
    'As long as this creature isn\'t modified, it has "{T}: Add {G}{G}."',
  ])('is not supported: %s', (text) => {
    expect(status(text)).not.toBe('supported');
  });
});

describe('near misses of the other conditions and triggers are not read', () => {
  const status = (type: string, text: string, extra = {}) =>
    parseOnly(
      syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine: type, oracleText: text, ...extra }),
    ).support.status;
  const GRANT = '"Whenever ~ deals combat damage to an opponent, you draw that many cards."';

  test.each([
    `As long as ~ is enchanted, equipped, or has a counter on it, ~ has ${GRANT}`,
    `As long as ~ is equipped, enchanted, and has a counter on it, ~ has ${GRANT}`,
    `As long as ~ is enchanted, enchanted, and has a counter on it, ~ has ${GRANT}`,
    `As long as ~ is enchanted, equipped, and has a +1/+1 counter on it, ~ has ${GRANT}`,
    `As long as another creature is enchanted, equipped, and has a counter on it, ~ has ${GRANT}`,
  ])('is not supported: %s', (text) => {
    expect(
      status('Creature — Ogre', text.replaceAll('~', 'SYNTHETIC Near Miss'), {
        power: '1',
        toughness: '1',
      }),
    ).not.toBe('supported');
  });

  test.each([
    // the second subject must be "another", or it could be the enchanted creature twice
    'Enchant creature\nWhenever enchanted creature or a modified creature you control dies, you gain 1 life.',
    // an Equipment is no Aura: "enchanted" needs an Aura
    'Equipment\nWhenever enchanted creature or another modified creature you control dies, you gain 1 life.',
  ])('is not supported: %s', (text) => {
    expect(status('Enchantment — Aura', text)).not.toBe('supported');
  });
});

describe('"enchanted creature or another ..." is one ability for either subject (CR 603.2c)', () => {
  const ELF_AURA = parsed(
    'SYNTHETIC Elf Aura',
    'Enchantment — Aura',
    'Enchant creature\nWhenever enchanted creature or another Elf you control dies, you gain 1 life.',
    { manaCost: '{1}' },
  );
  const ELF = parsed('SYNTHETIC Test Elf', 'Creature — Elf', '', {
    manaCost: '{G}',
    power: '1',
    toughness: '1',
  });
  const setup = (hostName: string) =>
    table(3)
      .define(ELF_AURA)
      .define(ELF)
      .seat(0)
      .battlefield(hostName, { label: 'host' })
      .battlefield(ELF_AURA.name, { attachedTo: 'host' })
      .battlefield(ELF.name, { label: 'elf' })
      .battlefield(BEARS, { label: 'other' })
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .hand(MURDER)
      .seat(1)
      .battlefield(ELF.name, { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
  const kill = (g: ScenarioGame, label: string) => {
    g.act(0).cast(MURDER, { targets: [label], pay: true });
    g.passAll();
  };

  test('the enchanted creature, which is no Elf, dies: the host member alone is enough', () => {
    const g = setup(BEARS);
    kill(g, 'host');
    expect(life(g, 0)).toBe(41);
  });

  test('an Elf you control that is not enchanted dies', () => {
    const g = setup(BEARS);
    kill(g, 'elf');
    expect(life(g, 0)).toBe(41);
  });

  test('the enchanted creature is an Elf too: still one trigger', () => {
    const g = setup(ELF.name);
    kill(g, 'host');
    expect(life(g, 0)).toBe(41);
  });

  test.each(['other', 'theirs'])(
    'a creature that is neither, or an Elf an opponent controls (%s): nothing',
    (label) => {
      const g = setup(BEARS);
      kill(g, label);
      expect(life(g, 0)).toBe(40);
    },
  );
});

describe('Kosei, Penitent Warlord: enchanted, equipped and a counter (CR 303.4, 301.5, 122.1)', () => {
  /** Kosei of seat 0 with what is asked, opponents with no creatures, then Kosei hits seat 1 and nobody blocks. */
  function hit(withAura: boolean, withEquipment: boolean, withCounter: boolean, seats: 2 | 3 | 4) {
    const b = table(seats)
      .seat(0)
      .battlefield(KOSEI.name, {
        label: 'kosei',
        ...(withCounter ? { counters: { '+1/+1': 1 } } : {}),
      });
    if (withAura) b.battlefield(AURA.name, { attachedTo: 'kosei' });
    if (withEquipment) b.battlefield(EQUIPMENT.name, { attachedTo: 'kosei' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.playCombat({
      attack: [{ attacker: 'kosei', target: { player: 1 } }],
      until: 'postcombatMain',
    });
    return g;
  }

  test('4 seats, all three: damage to one opponent draws that many cards and hits each other opponent', () => {
    const g = hit(true, true, true, 4);
    const power = g.view(0).battlefield.find((o) => o.id === g.id('kosei'))?.power ?? 0;
    expect(power).toBeGreaterThan(0);
    expect(life(g, 1)).toBe(40 - power);
    // Each other opponent is dealt that much damage by Kosei too: seats 2 and 3, not the controller.
    expect(life(g, 2)).toBe(40 - power);
    expect(life(g, 3)).toBe(40 - power);
    expect(life(g, 0)).toBe(40);
    expect(hand(g, 0)).toBe(power);
  });

  test('3 seats: the one other opponent is dealt the damage', () => {
    const g = hit(true, true, true, 3);
    const power = g.view(0).battlefield.find((o) => o.id === g.id('kosei'))?.power ?? 0;
    expect(life(g, 1)).toBe(40 - power);
    expect(life(g, 2)).toBe(40 - power);
    expect(life(g, 0)).toBe(40);
  });

  test.each([
    ['no Aura', false, true, true],
    ['no Equipment', true, false, true],
    ['no counter', true, true, false],
    ['nothing', false, false, false],
  ] as const)('%s: it has no such ability', (_name, aura, equipment, counter) => {
    const g = hit(aura, equipment, counter, 3);
    const power = g.view(0).battlefield.find((o) => o.id === g.id('kosei'))?.power ?? 0;
    expect(life(g, 1)).toBe(40 - power);
    expect(life(g, 2)).toBe(40);
    expect(hand(g, 0)).toBe(0);
  });
});

describe('Akki Battle Squad (CR 508.1, 500.8, 603.2)', () => {
  const addedPhases = (g: ScenarioGame) => g.state.turn.addedPhases?.length ?? 0;

  test('a modified creature attacks: all your modified creatures untap, and a combat phase is added', () => {
    const g = table(3)
      .seat(0)
      .battlefield(AKKI.name, { label: 'akki', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'plain' })
      .battlefield(BEARS, { label: 'marked', counters: { '+1/+1': 1 }, tapped: true })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'akki', target: { player: 1 } }]);
    g.expect.tapped('akki', true);
    g.passAll();
    // The trigger resolved: the modified creatures are untapped (Akki attacked and was tapped), the unmodified one was untouched.
    g.expect.tapped('akki', false);
    g.expect.tapped('marked', false);
    expect(addedPhases(g)).toBe(1);
  });

  test('two modified creatures attack together: one trigger, one added combat phase; only your creatures untap', () => {
    const g = table(3)
      .seat(0)
      .battlefield(AKKI.name, { label: 'akki', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'marked', counters: { '+1/+1': 1 } })
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 1 }, tapped: true })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'akki', target: { player: 1 } },
      { attacker: 'marked', target: { player: 2 } },
    ]);
    g.passAll();
    g.expect.tapped('akki', false);
    g.expect.tapped('marked', false);
    g.expect.tapped('theirs', true);
    expect(addedPhases(g)).toBe(1);
  });

  test('an unmodified attacker does not trigger it', () => {
    const g = table(3)
      .seat(0)
      .battlefield(AKKI.name, { label: 'akki' })
      .battlefield(BEARS, { label: 'plain' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'plain', target: { player: 1 } }]);
    g.passAll();
    expect(addedPhases(g)).toBe(0);
    g.expect.tapped('plain', true);
  });

  test('a modified creature an opponent controls attacking does not trigger it, and its modified creatures stay as they are', () => {
    const g = table(3)
      .seat(0)
      .battlefield(AKKI.name, { label: 'akki', counters: { '+1/+1': 1 }, tapped: true })
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 1 } })
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'theirs', target: { player: 2 } }]);
    g.passAll();
    expect(addedPhases(g)).toBe(0);
    g.expect.tapped('akki', true);
  });

  test('it triggers only once each turn: the second combat phase adds no third', () => {
    const g = table(3)
      .seat(0)
      .battlefield(AKKI.name, { label: 'akki', counters: { '+1/+1': 1 } })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'akki', target: { player: 1 } }]);
    g.passAll();
    expect(addedPhases(g)).toBe(1);
    // The first combat ends, the added combat phase begins and Akki attacks again.
    g.advanceTo('declareBlockers');
    while (g.state.pending?.kind === 'declareBlockers') g.act(g.deciding).declareBlockers([]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.state.turn.phase).toBe('combat');
    g.act(0).declareAttackers([{ attacker: 'akki', target: { player: 2 } }]);
    g.passAll();
    expect(addedPhases(g)).toBe(0);
    g.expect.tapped('akki', true);
  });
});

describe('One with the Kami (CR 603.10a, 700.9, 603.2c, 208.1)', () => {
  /** Seat 0: an enchanted 2/2, a 4/4 with counters, a plain 2/2 and three Swamps; seat 1 (and 3): a modified creature each. */
  function board(seats: 3 | 4 = 4) {
    const b = table(seats)
      .seat(0)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(KAMI.name, { attachedTo: 'host' })
      .battlefield(BEARS, { label: 'marked', counters: { '+1/+1': 2 } })
      .battlefield(BEARS, { label: 'plain' })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .hand(MURDER, WRATH.name)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 1 } });
    if (seats === 4) b.seat(3).battlefield(BEARS, { label: 'far', counters: { '+1/+1': 3 } });
    return b.at('precombatMain', { active: 0 }).build();
  }
  const kill = (g: ScenarioGame, label: string) => {
    g.act(0).cast(MURDER, { targets: [label], pay: true });
    g.passAll();
  };
  const dead = (g: ScenarioGame, seat: number) =>
    g.find({ name: BEARS, zone: 'graveyard', seat }).length;

  test('the enchanted creature dies: X Spirit tokens, X being its power; it is modified too and triggers once, not twice', () => {
    const g = board();
    kill(g, 'host');
    expect(dead(g, 0)).toBe(1);
    expect(spirits(g, 0)).toBe(2);
    g.expect.invariants();
  });

  test('another modified creature you control dies: its power as it last was, counters included', () => {
    const g = board();
    kill(g, 'marked');
    expect(dead(g, 0)).toBe(1);
    expect(spirits(g, 0)).toBe(4);
  });

  test('a creature of yours that is not modified dies: nothing', () => {
    const g = board();
    kill(g, 'plain');
    expect(dead(g, 0)).toBe(1);
    expect(spirits(g, 0)).toBe(0);
  });

  test.each(['theirs', 'far'])(
    'a modified creature an opponent controls dies (%s): nothing',
    (label) => {
      const g = board();
      kill(g, label);
      expect(spirits(g, 0)).toBe(0);
      expect(spirits(g, 1)).toBe(0);
    },
  );

  test('3 seats: the same', () => {
    const g = board(3);
    kill(g, 'marked');
    expect(spirits(g, 0)).toBe(4);
    expect(spirits(g, 1)).toBe(0);
    expect(spirits(g, 2)).toBe(0);
  });

  test('every creature dies at once: one trigger for each that counts, with its own power', () => {
    const g = board();
    g.act(0).cast(WRATH.name, { pay: true });
    g.passAll();
    while (g.state.pending?.kind === 'orderTriggers') g.act(g.deciding).orderTriggers(0, 1);
    g.passAll();
    // The enchanted 2/2 and the 4/4 with counters: 2 + 4 Spirits. The plain Bears and the opponents' creatures give none.
    expect(spirits(g, 0)).toBe(6);
    expect(spirits(g, 1)).toBe(0);
    expect(spirits(g, 3)).toBe(0);
  });

  test('the tokens are 1/1 colorless Spirits that you control', () => {
    const g = board();
    kill(g, 'host');
    const tokens = g.find({ name: 'Spirit', zone: 'battlefield', seat: 0 });
    expect(tokens).toHaveLength(2);
    g.expect.derived(tokens[0]?.id ?? '', {
      types: ['creature'],
      subtypes: ['Spirit'],
      colors: [],
    });
    g.expect.pt(tokens[0]?.id ?? '', 1, 1);
  });
});
