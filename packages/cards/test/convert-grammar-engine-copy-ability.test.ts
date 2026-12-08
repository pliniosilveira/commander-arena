// Copying an ability on the stack (CR 707.10, 707.10c): the Oracle text of Ashnod the Uncaring, Lithoform Engine (the lines it shares with the SYNTHETIC fixture) and Strionic Resonator goes
// through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine
// runs. The abilities are those of the SYNTHETIC siblings (`synthetic-copy-ability.ts`). The three cards are not in the golden corpus yet (the owner extracts them), so the stored card
// is built here from the Oracle text. Pins: CR 707.10 (a copy of an ability), 707.10c (new targets), 602.2b / 118.3 (a sacrifice in the cost), 603.4 (the "if" of the trigger).
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard as storedCard } from './convert-helpers';

function real(name: string, typeLine: string, oracleText: string, pt?: string): CardDefinition {
  const imported = importCard(
    storedCard({
      name,
      typeLine,
      oracleText,
      ...(pt === undefined ? {} : { power: pt, toughness: pt }),
    }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ashnod = real(
  'Ashnod the Uncaring',
  'Legendary Creature — Phyrexian Human',
  "Whenever you activate an ability of an artifact or creature that isn't a mana ability, if one or more permanents were sacrificed to activate it, you may copy that ability. You may choose new targets for the copy.",
  '2',
);
const lithoform = real(
  'Lithoform Engine',
  'Artifact',
  '{2}, {T}: Copy target activated or triggered ability you control. You may choose new targets for the copy.\n{4}, {T}: Copy target permanent spell you control.',
);
const resonator = real(
  'Strionic Resonator',
  'Artifact',
  '{2}, {T}: Copy target triggered ability you control. You may choose new targets for the copy.',
);

const ALTAR = 'SYNTHETIC Copy-Ability Altar';
const PRICK = 'SYNTHETIC Prick Rod';
const SCOUT = 'SYNTHETIC Needling Scout';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');

const top = (g: { readonly state: { readonly stack: readonly string[] } }): string =>
  g.state.stack.at(-1) ?? '';

describe('the real text lowers to the nodes of the SYNTHETIC fixtures', () => {
  test.each([
    [ashnod, 'SYNTHETIC Sacrifice Echo', 0, 0],
    [lithoform, 'SYNTHETIC Echo Engine', 0, 0],
    [lithoform, 'SYNTHETIC Echo Engine', 1, 1],
    [resonator, 'SYNTHETIC Echo Rod', 0, 0],
  ])('%#', (card, sibling, index, siblingIndex) => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.abilities[index]).toEqual(
      syntheticCard(sibling).faces[0]?.abilities[siblingIndex],
    );
  });
});

describe('Ashnod the Uncaring', () => {
  const table = () =>
    scenario({ seats: 4 })
      .define(ashnod)
      .define(syntheticCard(ALTAR))
      .define(syntheticCard(PRICK))
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ashnod.name, ALTAR, PRICK, BEARS, 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a sacrifice paid for an ability copies it, with a new target among three opponents', () => {
    const g = table();
    g.act(0).activate(ALTAR, { targets: [{ player: 1 }], pay: true });
    g.act(0).choosePermanents(BEARS);
    g.pass();
    g.pass();
    g.pass();
    g.pass();
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 38);
    g.expect.invariants();
  });

  test('an ability with no sacrifice is not copied', () => {
    const g = table();
    g.act(0).activate(PRICK, { targets: [{ player: 1 }], pay: true });
    g.expect.stack([`${PRICK} (ability)`]);
  });
});

describe('Lithoform Engine and Strionic Resonator', () => {
  const table = (card: CardDefinition) =>
    scenario({ seats: 4 })
      .define(card)
      .define(syntheticCard(PRICK))
      .define(syntheticCard(SCOUT))
      .seat(0)
      .library(...LIBRARY)
      .hand(SCOUT, BEARS)
      .battlefield(card.name, PRICK, 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Forest')
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Lithoform Engine copies an activated ability and the copy may be aimed at another opponent', () => {
    const g = table(lithoform);
    g.act(0).activate(PRICK, { targets: [{ player: 1 }], pay: true });
    g.act(0).activate(lithoform.name, { targets: [top(g)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(3, 39);
    g.expect.invariants();
  });

  test('Lithoform Engine copies a permanent spell, which becomes a token (CR 707.10f)', () => {
    const g = table(lithoform);
    g.act(0).cast(BEARS, { pay: true });
    g.act(0).activate(lithoform.name, { ability: 1, targets: [top(g)], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });

  test('Strionic Resonator copies a triggered ability but not an activated one', () => {
    const g = table(resonator);
    g.act(0).cast(SCOUT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).activate(resonator.name, { targets: [top(g)], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    const h = table(resonator);
    h.act(0).activate(PRICK, { targets: [{ player: 1 }], pay: true });
    expect(() => h.act(0).activate(resonator.name, { targets: [top(h)], pay: true })).toThrow();
  });
});
