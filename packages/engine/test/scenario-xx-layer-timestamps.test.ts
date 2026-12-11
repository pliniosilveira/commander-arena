// Layers, timestamps and summoning sickness: four deviations a rules audit found, each pinned here.
// Pins: CR 302.6 (summoning sickness reads only continuous control since the controller's most recent turn began), CR 613.7e and 613.7g (an attached
// Aura or Equipment, and a transformed permanent, get a new timestamp, which is about layers, not control), CR 604.3a (a power and toughness ability a
// resolving effect grants is not characteristic-defining) with CR 613.4b (so it applies in layer 7b in timestamp order), CR 613.7a (a static ability's
// effect has the later of its object's timestamp and the timestamp of the effect that gave the ability) and CR 613.6 (an effect that began to apply in
// layer 4 or 5 keeps applying when its source loses its abilities in layer 6).
// The cards defined in this file are SYNTHETIC; the others are real-card fixtures or SYNTHETIC fixtures of src/cards/fixtures/.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition, Effect, ObjectFilter, TargetSpec } from '../src/index';
import { CREATURE_TYPES, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const T1 = { kind: 'target', id: 't1' } as const;
const target = (filter: ObjectFilter): TargetSpec => ({
  id: 't1',
  what: { kind: 'object', filter: { zone: 'battlefield', ...filter } },
});
const sorcery = (name: string, oracleText: string, t: TargetSpec, effect: Effect) =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText,
    spell: { targets: [t], effect },
  });

const MUTE = 'SYNTHETIC Mute Permanent';
const mute = sorcery(MUTE, 'Target permanent loses all abilities until end of turn.', target({}), {
  kind: 'loseAllAbilities',
  objects: T1,
  duration: 'untilEndOfTurn',
});

const ROUSE = 'SYNTHETIC Rouse Land';
const rouse = sorcery(
  ROUSE,
  "Target land becomes a 4/4 Elemental creature. It's still a land.",
  target({ types: ['land'] }),
  {
    kind: 'sequence',
    effects: [
      {
        kind: 'setTypes',
        objects: T1,
        types: ['creature'],
        subtypes: ['Elemental'],
        additive: true,
        duration: 'permanent',
      },
      { kind: 'setPt', objects: T1, power: 4, toughness: 4, duration: 'permanent' },
    ],
  },
);

const LANDS_YOU_CONTROL = { kind: 'countOf', filter: { types: ['land'], controller: 'you' } };
const AWAKEN = 'SYNTHETIC Awaken Land';
const awaken = sorcery(
  AWAKEN,
  'Target land becomes a creature in addition to its other types and gains "This creature\'s power and toughness are each equal to the number of lands you control."',
  target({ types: ['land'] }),
  {
    kind: 'sequence',
    effects: [
      {
        kind: 'setTypes',
        objects: T1,
        types: ['creature'],
        additive: true,
        duration: 'permanent',
      },
      {
        kind: 'grantAbility',
        objects: T1,
        abilities: [
          {
            kind: 'static',
            static: {
              kind: 'characteristicPt',
              power: LANDS_YOU_CONTROL,
              toughness: LANDS_YOU_CONTROL,
            },
          } as Ability,
        ],
        duration: 'permanent',
      },
    ],
  } as Effect,
);

const ATTACHED = { kind: 'attached' } as const;
const SASH = 'SYNTHETIC Commander Sash';
const sash: CardDefinition = singleFace({
  name: SASH,
  manaCost: ['3'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Equipped creature has "Other commanders you control have lifelink." Equip {1}',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: ATTACHED,
        ability: {
          kind: 'static',
          static: {
            kind: 'grantKeyword',
            subject: {
              kind: 'filter',
              filter: { commander: true, controller: 'you' },
              other: true,
            },
            keyword: { kind: 'lifelink' },
          },
        } as never,
      },
    },
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] } },
  ],
});

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const hasKeyword = (g: ScenarioGame, card: string, keyword: string): boolean =>
  derive(g.state, g.object(card)).abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === keyword,
  );

describe('the cards are valid', () => {
  test.each([mute, rouse, awaken, sash])('$name', (def) => {
    expect(validateCard(def)).toEqual([]);
  });
});

describe('CR 302.6: summoning sickness reads continuous control, not the layer timestamp', () => {
  const RC = 'SYNTHETIC Reconfigure Blade'; // 1/3 Equipment creature, reconfigure {2}
  const ATTACH = 2;
  const UNATTACH = 3;

  test('an Equipment creature attached and unattached in the first main phase can still attack (CR 613.7e)', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(RC, BEARS, 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const before = g.object(RC).timestamp;
    g.act(0).activate(RC, { ability: ATTACH, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.attached(RC, BEARS);
    // CR 613.7e: attaching gives it a new timestamp.
    expect(g.object(RC).timestamp).toBeGreaterThan(before);
    g.act(0).activate(RC, { ability: UNATTACH, pay: true });
    g.passAll();
    g.expect.attached(RC, null);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(RC, true);
    g.expect.canAttack(BEARS, true);
  });

  test('a permanent that transforms gets a new timestamp (CR 613.7g) and can still attack', () => {
    const SQUIRE = 'SYNTHETIC Squire // Grown Knight'; // Squire 1/1, {1}: transform
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SQUIRE, { label: 'squire' })
      .battlefield('Plains', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const before = g.object('squire').timestamp;
    g.act(0).activate('squire', { pay: true });
    g.passAll();
    expect(derive(g.state, g.object('squire')).name).toBe('Grown Knight');
    expect(g.object('squire').timestamp).toBeGreaterThan(before);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack('squire', true);
  });

  test('a creature that entered this turn is still summoning sick after it transforms', () => {
    const SQUIRE = 'SYNTHETIC Squire // Grown Knight';
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SQUIRE, { label: 'squire', fresh: true })
      .battlefield(BEARS)
      .battlefield('Plains', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('squire', { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack('squire', false);
    g.expect.canAttack(BEARS, true);
  });

  test('a permanent turned face up gets a new timestamp (CR 613.7f) and can still attack', () => {
    const MORPH = 'SYNTHETIC Morph Bear'; // 4/4, morph {1}{G}
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(MORPH, { faceDown: 'morph', label: 'morph' })
      .battlefield('Forest', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const before = g.object('morph').timestamp;
    g.act(0).turnFaceUp('morph', { pay: true });
    g.expect.pt('morph', 4, 4);
    expect(g.object('morph').timestamp).toBeGreaterThan(before);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack('morph', true);
  });
});

describe('CR 604.3a, 613.4b: a power and toughness ability an effect grants applies in layer 7b, in timestamp order', () => {
  /** Six lands: the Forest that is animated and five Islands that pay. */
  const lands = () =>
    scenario()
      .define(mute)
      .define(rouse)
      .define(awaken)
      .seat(0)
      .library(...LIBRARY)
      .hand(MUTE, ROUSE, AWAKEN)
      .battlefield('Forest', { label: 'land' })
      .battlefield('Island', { count: 5 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('"becomes a 4/4", then the granted "equal to the number of lands you control": the later effect wins (6/6)', () => {
    const g = lands();
    g.act(0).cast(ROUSE, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.pt('land', 4, 4);
    g.act(0).cast(AWAKEN, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.pt('land', 6, 6);
    expect(derive(g.state, g.object('land')).basePower).toBe(6);
    g.expect.invariants();
  });

  test('the granted ability first, then "becomes a 4/4": the later effect wins (4/4)', () => {
    const g = lands();
    g.act(0).cast(AWAKEN, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.pt('land', 6, 6);
    g.act(0).cast(ROUSE, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.pt('land', 4, 4);
  });

  test('an ability granted after "loses all abilities" is had and applies (CR 613.7)', () => {
    const g = lands();
    g.act(0).cast(MUTE, { targets: ['land'], pay: true });
    g.passAll();
    g.act(0).cast(AWAKEN, { targets: ['land'], pay: true });
    g.passAll();
    g.expect.zone('land', 'battlefield', { seat: 0 });
    g.expect.pt('land', 6, 6);
  });
});

describe("CR 613.7a: a granted static ability has the later of its object's timestamp and the granting effect's", () => {
  const board = () =>
    scenario()
      .define(mute)
      .define(sash)
      .seat(0)
      .library(...LIBRARY)
      .hand(MUTE)
      .battlefield(BEARS, { label: 'host' })
      .battlefield(ANGEL, { label: 'cmd', commander: true })
      .battlefield(SASH)
      .battlefield('Island', { count: 3 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the commander loses all abilities, then the Equipment is attached to an older creature: the commander has lifelink', () => {
    const g = board();
    g.act(0).cast(MUTE, { targets: ['cmd'], pay: true });
    g.passAll();
    expect(hasKeyword(g, 'cmd', 'flying')).toBe(false);
    g.act(0).activate(SASH, { targets: ['host'], pay: true });
    g.passAll();
    g.expect.attached(SASH, 'host');
    // The equipped creature's ability gets the Equipment's new timestamp (CR 613.7e), later than "loses all abilities".
    expect(hasKeyword(g, 'cmd', 'lifelink')).toBe(true);
    expect(hasKeyword(g, 'cmd', 'flying')).toBe(false);
  });

  test('attached first, then the commander loses all abilities: no lifelink', () => {
    const g = board();
    g.act(0).activate(SASH, { targets: ['host'], pay: true });
    g.passAll();
    expect(hasKeyword(g, 'cmd', 'lifelink')).toBe(true);
    g.act(0).cast(MUTE, { targets: ['cmd'], pay: true });
    g.passAll();
    expect(hasKeyword(g, 'cmd', 'lifelink')).toBe(false);
  });
});

describe('CR 613.6: a layer 4 or 5 static effect keeps applying when its source loses all abilities in layer 6', () => {
  test('Maskwood Nexus that lost all abilities still makes creatures you control every creature type', () => {
    const g = scenario()
      .define(mute)
      .seat(0)
      .library(...LIBRARY)
      .hand(MUTE)
      .battlefield('Maskwood Nexus', BEARS, 'Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const every = [...new Set([...CREATURE_TYPES, 'Bear'])];
    g.expect.derived(BEARS, { subtypes: every });
    g.act(0).cast(MUTE, { targets: ['Maskwood Nexus'], pay: true });
    g.passAll();
    // The Nexus has lost its activated ability ...
    expect(derive(g.state, g.object('Maskwood Nexus')).abilities).toEqual([]);
    // ... and its layer 4 effect still applies.
    g.expect.derived(BEARS, { subtypes: every });
  });

  test('"has the power, toughness and creature types of the last creature card exiled with it" keeps both parts (layers 4 and 7b)', () => {
    const MIMIC = 'SYNTHETIC Grave Mimic'; // 1/1 Mimic, {1}: exile a creature card from a graveyard
    const g = scenario()
      .define(mute)
      .seat(0)
      .library(...LIBRARY)
      .hand(MUTE)
      .battlefield(MIMIC)
      .battlefield('Plains')
      .battlefield('Island')
      .graveyard(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(MIMIC, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pt(MIMIC, 2, 2);
    g.expect.derived(MIMIC, { subtypes: ['Bear', 'Mimic'] });
    g.act(0).cast(MUTE, { targets: [MIMIC], pay: true });
    g.passAll();
    g.expect.pt(MIMIC, 2, 2);
    g.expect.derived(MIMIC, { subtypes: ['Bear', 'Mimic'] });
  });
});
