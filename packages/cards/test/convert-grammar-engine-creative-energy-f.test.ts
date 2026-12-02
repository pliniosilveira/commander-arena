// The Creative Energy deck (issue 114), group F: keyword costs paid with energy. Salvation Colossus, a REAL card of the golden corpus read through the grammar only (no override),
// defined in an engine scenario and played through applyAction on three and four seats: "Unearth—Pay eight {E}." (CR 702.84a, 107.14, 118.3), with "Flying, vigilance, trample" and
// "Whenever you attack, other creatures you control get +2/+2 and gain indestructible until end of turn." (CR 508.1m, 611.2c). Razorfield Ripper's "Reconfigure—Pay {2} or {E}{E}{E}."
// (CR 702.151a, 601.2b, 107.14) is read; the card stays unsupported for its attack trigger, which another group reads, so the reconfigure line is played on a SYNTHETIC card.
import { readFileSync } from 'node:fs';
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type IrCost, type IrKeyword, lower, newContext } from '../src/convert/parser/index';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { span } from './parser-ir-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const COLOSSUS = real('Salvation Colossus');
const RIPPER = real('Razorfield Ripper');
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test('Salvation Colossus: supported, nothing left unparsed, validateCard is clean', () => {
    expect(COLOSSUS.card.support.status).toBe('supported');
    expect(COLOSSUS.card.support.unparsed).toEqual([]);
    expect(validateCard(COLOSSUS.card.definition)).toEqual([]);
  });

  test('Salvation Colossus: the unearth keyword carries the cost of eight energy counters', () => {
    const abilities = COLOSSUS.card.definition.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'unearth', cost: [{ kind: 'energy', count: 8 }] },
    });
  });

  test('Razorfield Ripper: only the attack trigger is left unread; the reconfigure line is read', () => {
    expect(RIPPER.card.support.status).toBe('unsupported');
    expect(RIPPER.card.support.unparsed.map((u) => u.text)).toEqual([
      'Whenever ~ or equipped creature attacks, you get {E}, then it gets +X/+X until end of turn, where X is the amount of {E} you have.',
    ]);
  });

  test('the reconfigure line lowers to the keyword with the mana cost and the energy as the other way to pay', () => {
    const def = parsed(
      'SYNTHETIC Energy Ripper',
      'Artifact Creature — Equipment Rhino',
      'Reconfigure—Pay {2} or {E}{E}{E}.',
      { manaCost: '{2}{W}', power: '3', toughness: '3', colors: ['W'] },
    );
    expect(def.faces[0]?.abilities).toEqual([
      {
        kind: 'keyword',
        keyword: {
          kind: 'reconfigure',
          cost: [{ kind: 'mana', symbols: ['2'] }],
          orCost: [{ kind: 'energy', count: 3 }],
        },
      },
    ]);
  });
});

describe('lowering (CR 702.84a, 702.151a, 107.14)', () => {
  const at = (rule: string) => ({ span: span(), rule });
  const mana: IrCost = { kind: 'mana', symbols: ['2'], ...at('cost.mana') };
  const energy = (count: number): IrCost => ({ kind: 'energy', count, ...at('cost.energy') });
  const keyword = (name: string, cost: IrCost[], orCost?: IrCost[]): IrKeyword => ({
    kind: 'keyword',
    name,
    params: [],
    cost,
    ...(orCost === undefined ? {} : { orCost }),
    ...at(`keyword.${name}`),
  });
  const lowerOne = (k: IrKeyword) =>
    lower(k, newContext('ability', ['artifact', 'creature'], ['Equipment']));

  test('unearth with an energy cost lowers to the keyword with that cost', () => {
    expect(lowerOne(keyword('unearth', [energy(8)]))).toMatchObject({
      ok: true,
      value: {
        kind: 'abilities',
        abilities: [
          { kind: 'keyword', keyword: { kind: 'unearth', cost: [{ kind: 'energy', count: 8 }] } },
        ],
      },
      rule: 'keyword.unearth-energy',
    });
  });

  test('reconfigure: a mana cost or an energy cost; the other way round, or two costs, is refused', () => {
    expect(lowerOne(keyword('reconfigure', [mana], [energy(3)]))).toMatchObject({
      ok: true,
      value: {
        kind: 'abilities',
        abilities: [
          {
            kind: 'keyword',
            keyword: {
              kind: 'reconfigure',
              cost: [{ kind: 'mana', symbols: ['2'] }],
              orCost: [{ kind: 'energy', count: 3 }],
            },
          },
        ],
      },
      rule: 'keyword.reconfigure-or-energy',
    });
    expect(lowerOne(keyword('reconfigure', [energy(3)], [mana])).ok).toBe(false);
    expect(lowerOne(keyword('reconfigure', [mana], [energy(3), energy(1)])).ok).toBe(false);
    // Only Equip and Reconfigure have another way to pay.
    expect(lowerOne(keyword('unearth', [mana], [energy(3)])).ok).toBe(false);
  });
});

describe('Salvation Colossus (CR 702.84a, 107.14, 118.3)', () => {
  const NAME = COLOSSUS.golden.name;
  const table = (seats: 3 | 4, energy: number) => {
    let b = scenario({ seats })
      .define(COLOSSUS.card.definition)
      .seat(0)
      .energy(energy)
      .library(...FILLER)
      .graveyard(NAME)
      .battlefield(BEARS);
    for (let s = 1; s < seats; s++) b = b.seat(s).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const unearths = (g: ReturnType<typeof table>) =>
    getLegalActions(g.state, 0).filter((a) => a.kind === 'activate' && a.object === g.id(NAME));

  test('with seven energy it cannot be unearthed (CR 118.3)', () => {
    expect(unearths(table(3, 7))).toEqual([]);
  });

  test('unearthed for eight energy: it returns with haste, attacks, pumps the others, and is exiled at the end step', () => {
    const g = table(4, 9);
    expect(unearths(g)).toHaveLength(1);
    g.act(0).activate(NAME, { pay: true });
    g.expect.energy(0, 1);
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.playCombat({
      attack: [
        { attacker: NAME, target: { player: 1 } },
        { attacker: BEARS, target: { player: 2 } },
      ],
      until: 'postcombatMain',
    });
    // "Whenever you attack": the Bears get +2/+2 until end of turn, the Colossus does not (it is not another creature).
    g.expect.pt(BEARS, 4, 4);
    g.expect.pt(NAME, 9, 9);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Reconfigure—Pay {2} or {E}{E}{E} read from text (CR 702.151a, 601.2b, 107.14)', () => {
  const RIP = parsed(
    'SYNTHETIC Energy Ripper',
    'Artifact Creature — Equipment Rhino',
    'Equipped creature gets +1/+1.\nReconfigure—Pay {2} or {E}{E}{E}.',
    { manaCost: '{2}{W}', power: '3', toughness: '3', colors: ['W'] },
  );
  const table = (energy: number) =>
    scenario({ seats: 3 })
      .define(RIP)
      .seat(0)
      .energy(energy)
      .library(...FILLER)
      .battlefield(RIP.name, BEARS)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('with three energy and no mana it attaches by paying the energy', () => {
    const g = table(3);
    const offered = getLegalActions(g.state, 0).flatMap((a) =>
      a.kind === 'activate' && a.object === g.id(RIP.name) ? [a.abilityIndex] : [],
    );
    expect(offered).toHaveLength(1);
    const [index] = offered;
    if (index === undefined) throw new Error('expected an activation');
    g.act(0).activate(RIP.name, { ability: index, targets: [BEARS], pay: true });
    g.expect.energy(0, 0);
    g.passAll();
    g.expect.attached(RIP.name, BEARS);
    g.expect.pt(BEARS, 3, 3);
    g.expect.invariants();
  });

  test('with two energy and no mana it cannot be activated', () => {
    const g = table(2);
    expect(
      getLegalActions(g.state, 0).filter(
        (a) => a.kind === 'activate' && a.object === g.id(RIP.name),
      ),
    ).toEqual([]);
  });
});
