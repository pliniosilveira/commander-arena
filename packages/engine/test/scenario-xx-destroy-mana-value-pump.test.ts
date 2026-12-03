// "{3}{R}: Destroy target artifact. This creature gets +X/+0 until end of turn, where X is that
// artifact's mana value": a pump that reads the mana value of the target of the destroy before it.
// Pins: CR 202.3 (Mana Value): the total amount of mana in the mana cost; CR 202.3e: an {X} in the
// mana cost of an object on the battlefield is 0; CR 202.3a / 111.4: a token with no mana cost has
// mana value 0; CR 608.2h: an effect that needs information about an object that left the
// battlefield uses its last-known information, so the pump counts the artifact that was destroyed;
// CR 701.8a (Destroy) and CR 702.12b (Indestructible): an indestructible permanent is not destroyed,
// and the pump after it still happens (the ability does not depend on the destruction);
// CR 608.2b: an ability whose only target is illegal on resolution does nothing, so no pump.
// Cards: SYNTHETIC Smelter (the ability under test, written as the AST the parser lowers),
// SYNTHETIC Trinket (artifact, mana value 3), SYNTHETIC Sturdy Trinket (indestructible, 3),
// SYNTHETIC Scaling Trinket ({X}{1}), SYNTHETIC Treasure Maker (creates a Treasure token),
// SYNTHETIC Smash (destroys target artifact), and the real Mountain.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition } from '../src/index';
import { scenario } from '../src/testing/index';

const ARTIFACT_TARGET = {
  id: 't1',
  what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } },
} as const;

const smelterAbility = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['3', 'R'] }],
  targets: [ARTIFACT_TARGET],
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
      {
        kind: 'modifyPt',
        objects: { kind: 'this' },
        power: { kind: 'manaValueOf', of: { kind: 'target', id: 't1' } },
        toughness: 0,
        duration: 'untilEndOfTurn',
      },
    ],
  },
} as unknown as Ability;

const SMELTER = singleFace({
  name: 'SYNTHETIC Smelter',
  manaCost: ['4', 'R', 'R'],
  types: ['creature'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 5,
  toughness: 5,
  oracleText:
    '{3}{R}: Destroy target artifact. ~ gets +X/+0 until end of turn, where X is that artifact’s mana value.',
  abilities: [smelterAbility],
});

const artifact = (name: string, manaCost: readonly string[], abilities: readonly Ability[] = []) =>
  singleFace({
    name,
    manaCost,
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities,
  });

const TRINKET = artifact('SYNTHETIC Trinket', ['3']);
const STURDY = artifact(
  'SYNTHETIC Sturdy Trinket',
  ['3'],
  [{ kind: 'keyword', keyword: { kind: 'indestructible' } }],
);
const SCALING = artifact('SYNTHETIC Scaling Trinket', ['X', '1']);

const TREASURE_MAKER: CardDefinition = singleFace({
  name: 'SYNTHETIC Treasure Maker',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Create a Treasure token.',
  spell: {
    effect: {
      kind: 'createToken',
      token: { kind: 'preset', preset: 'Treasure' },
      count: 1,
    },
  },
} as unknown as Parameters<typeof singleFace>[0]);

const SMASH: CardDefinition = singleFace({
  name: 'SYNTHETIC Smash',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Destroy target artifact.',
  spell: {
    targets: [ARTIFACT_TARGET],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
} as unknown as Parameters<typeof singleFace>[0]);

const LANDS = ['Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;

const base = () =>
  scenario()
    .define(SMELTER)
    .define(TRINKET)
    .define(STURDY)
    .define(SCALING)
    .define(TREASURE_MAKER)
    .define(SMASH)
    .seat(0)
    .battlefield(SMELTER.name, ...LANDS);

describe('destroy target artifact, then +X/+0 with X the artifact’s mana value', () => {
  test('an artifact with mana value 3 is destroyed and the Smelter gets +3/+0', () => {
    const g = base().seat(1).battlefield(TRINKET.name).build();
    g.act(0).activate(SMELTER.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    g.expect.zone(TRINKET.name, 'graveyard', { seat: 1 });
    g.expect.pt(SMELTER.name, 8, 5);
    g.expect.invariants();
  });

  test('your own artifact works the same way (any controller)', () => {
    const g = base().battlefield(TRINKET.name).build();
    g.act(0).activate(SMELTER.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    g.expect.zone(TRINKET.name, 'graveyard', { seat: 0 });
    g.expect.pt(SMELTER.name, 8, 5);
  });

  test('an indestructible artifact stays, and the pump still happens (CR 702.12b)', () => {
    const g = base().seat(1).battlefield(STURDY.name).build();
    g.act(0).activate(SMELTER.name, { targets: [STURDY.name], pay: true });
    g.passAll();
    g.expect.zone(STURDY.name, 'battlefield', { seat: 1 });
    g.expect.pt(SMELTER.name, 8, 5);
  });

  test('an {X} in the mana cost counts as 0 on the battlefield (CR 202.3e)', () => {
    const g = base().seat(1).battlefield(SCALING.name).build();
    g.act(0).activate(SMELTER.name, { targets: [SCALING.name], pay: true });
    g.passAll();
    g.expect.zone(SCALING.name, 'graveyard', { seat: 1 });
    // {X}{1} with X = 0 is mana value 1.
    g.expect.pt(SMELTER.name, 6, 5);
  });

  test('a token has no mana cost: mana value 0, the pump adds nothing (CR 202.3a)', () => {
    const g = base().seat(1).hand(TREASURE_MAKER.name).battlefield('Mountain').build();
    g.act(0).pass();
    g.act(1).cast(TREASURE_MAKER.name, { pay: true });
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 1 });
    g.act(0).activate(SMELTER.name, { targets: ['Treasure'], pay: true });
    g.passAll();
    g.expect.pt(SMELTER.name, 5, 5);
    g.expect.invariants();
  });

  test('the target destroyed in response: the ability does nothing, no pump (CR 608.2b)', () => {
    const g = base().seat(1).hand(SMASH.name).battlefield(TRINKET.name, 'Mountain').build();
    g.act(0).activate(SMELTER.name, { targets: [TRINKET.name], pay: true });
    g.act(0).pass();
    g.act(1).cast(SMASH.name, { targets: [TRINKET.name], pay: true });
    g.passAll();
    g.expect.zone(TRINKET.name, 'graveyard', { seat: 1 });
    g.expect.pt(SMELTER.name, 5, 5);
    g.expect.invariants();
  });
});
