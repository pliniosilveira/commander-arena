// Champion (CR 702.72a, 702.72b, 607.2k): "Champion an [object]" is "When this permanent enters, sacrifice it unless you exile another [object] you control" and "When this permanent
// leaves the battlefield, return the exiled card to the battlefield under its owner's control", two linked abilities. Pins: the choice to exile or not, no question and a sacrifice
// with nothing to exile, only another object of the named kind of the controller, a token that is exiled, the card coming back under its owner's control when the permanent leaves,
// and the permanent that left before its enters ability resolved (the card stays exiled, CR 400.7). Three seats. Cards: SYNTHETIC, and the real Grizzly Bears and Llanowar Elves.
import { describe, expect, test } from 'vitest';
import type { CardDefinition } from '../src/index';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CHAMP = 'SYNTHETIC Elf Champion';
const BEAST_CHAMP = 'SYNTHETIC Creature Champion';
const UNSUMMON = 'SYNTHETIC Unsummon';
const ELF = 'Llanowar Elves';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Forest');

const champion = (name: string, filter: object): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Elf'],
    colors: [],
    colorIdentity: [],
    power: 5,
    toughness: 5,
    oracleText: '',
    abilities: [{ kind: 'keyword', keyword: { kind: 'champion', filter } }],
  });

const elfChampion = champion(CHAMP, { subtypes: ['Elf'] });
const creatureChampion = champion(BEAST_CHAMP, { types: ['creature'] });
const unsummon = singleFaceCard({
  name: UNSUMMON,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: '',
  abilities: [],
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
  },
});

const elfMaker = singleFaceCard({
  name: 'SYNTHETIC Elf Call',
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: '',
  abilities: [],
  spell: {
    targets: [],
    effect: {
      kind: 'createToken',
      count: 1,
      token: {
        kind: 'custom',
        definition: {
          name: 'Elf Warrior',
          types: ['creature'],
          subtypes: ['Elf', 'Warrior'],
          colors: ['G'],
          power: 1,
          toughness: 1,
          supertypes: [],
          manaCost: null,
          loyalty: null,
          defense: null,
          oracleText: '',
          abilities: [],
        },
      },
    },
  },
});

function start(setup: (b: ReturnType<typeof scenario>) => void) {
  let b = scenario({ seats: 3 });
  for (const c of [elfChampion, creatureChampion, unsummon, elfMaker]) b = b.define(c);
  b.seat(1).library(...FILLER);
  b.seat(2).library(...FILLER);
  setup(b);
  return b.at('precombatMain', { active: 0 }).build();
}

const cast = (g: ReturnType<typeof start>, name: string) => {
  g.act(0).cast(name).pay();
  g.passAll();
};

describe('champion (CR 702.72a)', () => {
  test('the cards are valid, and champion names creature types or a creature', () => {
    expect(validateCard(elfChampion)).toEqual([]);
    expect(validateCard(creatureChampion)).toEqual([]);
    expect(validateCard(champion('SYNTHETIC Bad', { types: ['land'] })).length).toBeGreaterThan(0);
    expect(validateCard(champion('SYNTHETIC Bare', {})).length).toBeGreaterThan(0);
  });

  test('exiling another Elf keeps the permanent; leaving, it returns the card', () => {
    const g = start((b) => {
      b.seat(0)
        .hand(CHAMP, UNSUMMON)
        .battlefield(ELF, BEARS, 'Forest', 'Island')
        .library(...FILLER);
    });
    cast(g, CHAMP);
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    // Only the other Elf: not the Bears, not the champion itself.
    expect(g.state.pending).toMatchObject({ min: 0, max: 1 });
    const asked = g.state.pending;
    expect(asked?.kind === 'choosePermanent' ? asked.legal.length : 0).toBe(1);
    g.act(0).choosePermanents(ELF);
    g.expect.zone(CHAMP, 'battlefield', { seat: 0 });
    g.expect.zone(ELF, 'exile', { seat: 0 });
    g.act(0)
      .cast(UNSUMMON, { targets: [CHAMP] })
      .pay();
    g.passAll();
    g.passAll();
    g.expect.zone(ELF, 'battlefield', { seat: 0 });
    g.expect.zone(CHAMP, 'hand', { seat: 0 });
  });

  test('a token Elf may be exiled: the permanent stays, and nothing comes back', () => {
    const g = start((b) => {
      b.seat(0)
        .hand('SYNTHETIC Elf Call', CHAMP, UNSUMMON)
        .battlefield('Forest', 'Forest', 'Island')
        .library(...FILLER);
    });
    cast(g, 'SYNTHETIC Elf Call');
    cast(g, CHAMP);
    g.passAll();
    g.act(0).choosePermanents('Elf Warrior');
    g.expect.zone(CHAMP, 'battlefield', { seat: 0 });
    g.act(0)
      .cast(UNSUMMON, { targets: [CHAMP] })
      .pay();
    g.passAll();
    g.passAll();
    expect(g.state.battlefield).toHaveLength(3);
  });

  test('declining to exile sacrifices it', () => {
    const g = start((b) => {
      b.seat(0)
        .hand(CHAMP)
        .battlefield(ELF, 'Forest')
        .library(...FILLER);
    });
    cast(g, CHAMP);
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone(CHAMP, 'graveyard', { seat: 0 });
    g.expect.zone(ELF, 'battlefield', { seat: 0 });
  });

  test('with no other Elf of its controller it is sacrificed without a question', () => {
    const g = start((b) => {
      b.seat(0)
        .hand(CHAMP)
        .battlefield(BEARS, 'Forest')
        .library(...FILLER);
      b.seat(2).battlefield(ELF);
    });
    cast(g, CHAMP);
    g.passAll();
    g.expect.zone(CHAMP, 'graveyard', { seat: 0 });
    g.expect.zone(ELF, 'battlefield', { seat: 2 });
  });

  test('a card another player owns comes back under its owner’s control', () => {
    const g = start((b) => {
      b.seat(0)
        .hand(CHAMP, UNSUMMON)
        .battlefield('Forest', 'Island')
        .library(...FILLER);
      b.seat(2).battlefield(ELF, { controller: 0 });
    });
    cast(g, CHAMP);
    g.passAll();
    g.act(0).choosePermanents(ELF);
    g.act(0)
      .cast(UNSUMMON, { targets: [CHAMP] })
      .pay();
    g.passAll();
    g.passAll();
    g.expect.zone(ELF, 'battlefield', { seat: 2 });
    const elf = g.state.battlefield.map((id) => g.state.objects[id]).find((o) => o?.owner === 2);
    expect(elf && controllerOf(g.state, elf)).toBe(2);
  });

  test('"champion a creature" takes any other creature', () => {
    const g = start((b) => {
      b.seat(0)
        .hand(BEAST_CHAMP)
        .battlefield(BEARS, 'Forest')
        .library(...FILLER);
    });
    cast(g, BEAST_CHAMP);
    g.passAll();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEAST_CHAMP, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });

  test('gone before its enters ability resolves: the card exiled then never comes back', () => {
    const g = start((b) => {
      b.seat(0)
        .hand(CHAMP, UNSUMMON)
        .battlefield(ELF, 'Forest', 'Island')
        .library(...FILLER);
    });
    g.act(0).cast(CHAMP).pay();
    g.pass(0);
    g.pass(1);
    g.pass(2);
    // The enters ability is on the stack: the champion returns to the hand in response, and its leaves ability, with nothing exiled, resolves first.
    g.act(0)
      .cast(UNSUMMON, { targets: [CHAMP] })
      .pay();
    g.passAll();
    g.passAll();
    g.passAll();
    g.act(0).choosePermanents(ELF);
    g.expect.zone(ELF, 'exile', { seat: 0 });
    g.expect.zone(CHAMP, 'hand', { seat: 0 });
  });
});
