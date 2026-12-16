// Manascape Refractor (Enhanced Evolution, issue 198), run as written: "This artifact enters tapped. This artifact has all activated abilities of all lands on the battlefield. You may spend
// mana as though it were mana of any color to pay the activation costs of this artifact's abilities." (CR 613.1f, 305.6, 609.4b, 602.2b, 113.6). The real card is read through the grammar;
// the lands with abilities of their own are SYNTHETIC (their names start with "SYNTHETIC"), written with the wording of real cards.
import { type Action, getLegalActions, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const REFRACTOR_TEXT =
  "This artifact enters tapped.\nThis artifact has all activated abilities of all lands on the battlefield.\nYou may spend mana as though it were mana of any color to pay the activation costs of this artifact's abilities.";

const REFRACTOR = parsed(
  'Manascape Refractor',
  'Artifact',
  REFRACTOR_TEXT.replaceAll('this artifact', '~').replaceAll('This artifact', '~'),
  { manaCost: '{3}' },
);

// A land with an activated ability that is not a mana ability, paid with colored mana.
const CLINIC = parsed('SYNTHETIC Clinic Land', 'Land', '{W}, {T}: You gain 3 life.');
// A land whose only ability is triggered, and one whose only ability is static: nothing for the Refractor to gain.
const TRIGGERED = parsed('SYNTHETIC Chime Land', 'Land', 'When ~ enters, you gain 1 life.');
const STATIC = parsed('SYNTHETIC Quiet Land', 'Land', 'Creatures you control get +1/+1.');
// A land that makes colorless mana.
const WASTE = parsed('SYNTHETIC Waste Land', 'Land', '{T}: Add {C}.');
// A filter land: a mana ability that costs mana.
const FILTER = parsed(
  'SYNTHETIC Filter Land',
  'Land',
  '{R/G}, {T}: Add {R}{R}, {R}{G}, or {G}{G}.',
);
// An artifact land that has the same ability as the Refractor: two of them must not loop.
const ARTIFACT_LAND = parsed(
  'SYNTHETIC Mirror Land',
  'Artifact Land',
  '~ has all activated abilities of all lands on the battlefield.',
);
const STONE_RAIN = parsed('SYNTHETIC Stone Rain', 'Sorcery', 'Destroy target land.', {
  manaCost: '{2}{R}',
  colors: ['R'],
});

describe('Manascape Refractor: the grammar', () => {
  test('the real card is fully supported through the grammar only', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'Manascape Refractor',
        typeLine: 'Artifact',
        oracleText: REFRACTOR_TEXT,
        manaCost: '{3}',
      }),
    );
    expect(imported.support.status).toBe('supported');
    const json = JSON.stringify(imported.definition.faces);
    expect(json).toContain('"onBattlefield":true');
    expect(json).toContain('"abilitiesPayAsAnyColor"');
  });
});

const base = (seats: 2 | 3 | 4) =>
  scenario({ seats })
    .define(REFRACTOR)
    .define(CLINIC)
    .define(TRIGGERED)
    .define(STATIC)
    .define(WASTE)
    .define(FILTER)
    .define(ARTIFACT_LAND)
    .define(STONE_RAIN);

type Game = ReturnType<ReturnType<typeof base>['build']>;

const refractorId = (g: Game, seat = 0): ObjectId =>
  g.id({ name: 'Manascape Refractor', zone: 'battlefield', seat });

/** The mana abilities the seat can tap the object for now, by the index of the ability. */
const manaAbilities = (g: Game, seat: number, id: ObjectId): number[] => [
  ...new Set(
    getLegalActions(g.state, seat).flatMap((a) =>
      a.kind === 'activateAbility' && a.source === id ? [a.abilityIndex] : [],
    ),
  ),
];

/** The index of the activated ability that is not a mana ability the seat can activate on the object now, for each one. */
const activated = (g: Game, seat: number, id: ObjectId): number[] =>
  getLegalActions(g.state, seat).flatMap((a: Action) =>
    a.kind === 'activate' && a.object === id ? [a.abilityIndex] : [],
  );

describe('Manascape Refractor: the activated abilities of all lands on the battlefield', () => {
  test('has the mana ability of the basic land type of every land, whoever controls it (3 seats)', () => {
    const g = base(3)
      .seat(0)
      .battlefield('Manascape Refractor', 'Forest')
      .seat(1)
      .battlefield('Island')
      .seat(2)
      .battlefield('Swamp')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // One mana ability for each of the three lands.
    expect(manaAbilities(g, 0, refractorId(g))).toHaveLength(3);
    g.expect.invariants();
  });

  test('the Refractor of any seat has the abilities of all lands (4 seats)', () => {
    const g = base(4)
      .seat(0)
      .battlefield('Forest')
      .seat(1)
      .battlefield('Manascape Refractor', 'Island')
      .seat(2)
      .battlefield('Manascape Refractor')
      .seat(3)
      .battlefield('Swamp', 'Swamp')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    // Forest, Island and Swamp (the two Swamps have the same ability, offered once): the other Refractor is no land and adds none.
    expect(manaAbilities(g, 1, refractorId(g, 1))).toHaveLength(3);
    g.expect.invariants();
  });

  test('taps for the color of a land an opponent controls, and the mana goes to the controller of the Refractor', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Manascape Refractor')
      .seat(1)
      .battlefield('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const [only] = manaAbilities(g, 0, refractorId(g));
    expect(only).toBeDefined();
    g.act(0).tapForMana('Manascape Refractor', { ability: only as number });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['U']);
    expect(g.state.seats[1]?.manaPool).toHaveLength(0);
    expect(g.state.objects[refractorId(g)]?.tapped).toBe(true);
    g.expect.invariants();
  });

  test('has the activated ability of a land that is not a mana ability, and uses it with itself as the source', () => {
    const g = base(3)
      .seat(0)
      .battlefield('Manascape Refractor', 'Forest', 'Plains')
      .seat(2)
      .battlefield(CLINIC.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = refractorId(g);
    const [index] = activated(g, 0, id);
    expect(index).toBeDefined();
    const before = g.state.seats[0]?.life ?? 0;
    g.act(0).activate('Manascape Refractor', { ability: index as number, pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(before + 3);
    // The Refractor is the one tapped as the cost, not the land that has the ability printed.
    expect(g.state.objects[id]?.tapped).toBe(true);
    expect(g.state.objects[g.id({ name: CLINIC.name, zone: 'battlefield', seat: 2 })]?.tapped).toBe(
      false,
    );
    g.expect.invariants();
  });

  test('an ability goes away when its land leaves the battlefield (CR 613.1f, 611.3a)', () => {
    const g = base(2)
      .seat(0)
      .hand(STONE_RAIN.name)
      .battlefield('Manascape Refractor', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .battlefield(CLINIC.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = refractorId(g);
    // Mountains for the {R} of the spell: the Refractor taps for {R} too, so the Clinic ability is paid with {R} while it is there.
    expect(activated(g, 0, id)).toHaveLength(1);
    g.act(0).cast(STONE_RAIN.name, { targets: [{ name: CLINIC.name }], pay: true });
    g.passAll();
    g.expect.zone(CLINIC.name, 'graveyard', { seat: 1 });
    expect(activated(g, 0, id)).toHaveLength(0);
    g.expect.invariants();
  });

  test('triggered and static abilities of lands are not gained, nor are cards in a graveyard or a hand counted', () => {
    const g = base(2)
      .seat(0)
      .hand('Forest')
      .battlefield('Manascape Refractor', TRIGGERED.name, STATIC.name)
      .graveyard('Forest')
      .seat(1)
      .battlefield(TRIGGERED.name, STATIC.name)
      .graveyard('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = refractorId(g);
    expect(manaAbilities(g, 0, id)).toHaveLength(0);
    expect(activated(g, 0, id)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a nonland permanent with a mana ability gives nothing', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Manascape Refractor', 'Llanowar Elves', 'Sol Ring')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(manaAbilities(g, 0, refractorId(g))).toHaveLength(0);
  });

  test('two permanents that both read the lands of the battlefield do not loop (CR 613.1f)', () => {
    const g = base(2)
      .seat(0)
      .battlefield(ARTIFACT_LAND.name, ARTIFACT_LAND.name, 'Forest')
      .seat(1)
      .battlefield('Manascape Refractor')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    // The Forest gives its ability to the Refractor; the artifact lands have nothing of their own to give.
    expect(manaAbilities(g, 1, refractorId(g, 1)).length).toBeGreaterThanOrEqual(1);
    g.expect.invariants();
  });
});

describe('Manascape Refractor: mana of any color pays for its abilities (CR 609.4b)', () => {
  test('a colored symbol of the cost is paid with mana of another color', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Manascape Refractor', 'Forest', 'Forest')
      .seat(1)
      .battlefield(CLINIC.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = refractorId(g);
    // {W}, {T}: the Forests make {G} and pay {W}.
    const [index] = activated(g, 0, id);
    expect(index).toBeDefined();
    const before = g.state.seats[0]?.life ?? 0;
    g.act(0).activate('Manascape Refractor', { ability: index as number, pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(before + 3);
    g.expect.invariants();
  });

  test('colorless mana still pays only generic mana', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Manascape Refractor', WASTE.name)
      .seat(1)
      .battlefield(CLINIC.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(activated(g, 0, refractorId(g))).toHaveLength(0);
  });

  test('the permission is the Refractor own: the land that has the ability printed cannot spend mana of another color', () => {
    const g = base(2)
      .seat(0)
      .battlefield(CLINIC.name, 'Forest', 'Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(activated(g, 0, g.id({ name: CLINIC.name, zone: 'battlefield', seat: 0 }))).toHaveLength(
      0,
    );
  });

  test('another Refractor in play does not give a land the permission', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Manascape Refractor', CLINIC.name, 'Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(activated(g, 0, g.id({ name: CLINIC.name, zone: 'battlefield', seat: 0 }))).toHaveLength(
      0,
    );
    expect(activated(g, 0, refractorId(g))).toHaveLength(1);
  });

  test('a mana ability that costs mana is paid with mana of any color too', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Manascape Refractor', 'Plains')
      .seat(1)
      .battlefield(FILTER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // Without mana in the pool only the Plains ability is offered, not the filter ability.
    const plainsOnly = manaAbilities(g, 0, refractorId(g));
    expect(plainsOnly).toHaveLength(1);
    g.act(0).tapForMana('Plains');
    // {R/G} is paid with the {W} in the pool (the Refractor taps for the filter ability, CR 605.3a).
    const [index] = manaAbilities(g, 0, refractorId(g)).filter((i) => !plainsOnly.includes(i));
    expect(index).toBeDefined();
    g.act(0).tapForMana('Manascape Refractor', { ability: index as number, combination: 'GG' });
    expect(g.state.seats[0]?.manaPool.map((m) => m.color).sort()).toEqual(['G', 'G']);
    g.expect.invariants();
  });

  test('the filter land with the ability printed cannot pay its cost with mana of another color', () => {
    const g = base(2)
      .seat(0)
      .battlefield(FILTER.name, 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).tapForMana('Plains');
    expect(
      manaAbilities(g, 0, g.id({ name: FILTER.name, zone: 'battlefield', seat: 0 })),
    ).toHaveLength(0);
  });
});
