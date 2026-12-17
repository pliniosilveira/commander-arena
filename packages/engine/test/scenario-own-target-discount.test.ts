// "This spell costs {2} less to cast if it targets a Dinosaur you control." (Savage Stomp): the discount of the spell's own text, known only once the targets are chosen (CR 601.2c, 601.2f).
// The spell is castable on the discount alone only while a legal target gives it, and the target question then offers only the targets that leave a cost the player can pay (CR 601.2h).
// Found in a real game: the AI was offered the spell with no Dinosaur on its side, cast it, and could not pay.
// Pins: CR 601.2c, 601.2f, 601.2h. All the spells are SYNTHETIC; the creatures are real or SYNTHETIC fixtures.
import { describe, expect, test } from 'vitest';
import { applyAction, type CardDefinition } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LIBRARY = ['Plains', 'Plains', 'Plains'];
const STOMP = 'SYNTHETIC Discount Stomp';
const SECOND = 'SYNTHETIC Second Slot Stomp';
const MODAL = 'SYNTHETIC Modal Stomp';
const VANILLA = 'SYNTHETIC Vanilla 3/3';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';

const mine = { zone: 'battlefield', types: ['creature'], controller: 'you' } as const;
const theirs = { zone: 'battlefield', types: ['creature'], controller: 'opponent' } as const;

/** {2}{G}: costs {2} less if it targets a Bear you control. Target creature you control, then target creature an opponent controls. */
const discounted = (name: string, filter: object, extra: object): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: ['2', 'G'],
    types: ['sorcery'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC: This spell costs {2} less to cast if it targets a creature of a kind.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
        condition: { kind: 'spellTargets', filter },
      },
    ],
    ...extra,
  } as Parameters<typeof singleFaceCard>[0]);

const fight = {
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: mine } },
      { id: 't2', what: { kind: 'object', filter: theirs } },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't2' } },
  },
};
const stomp = discounted(STOMP, { ...mine, subtypes: ['Bear'] }, fight);
/** The same spell, the discount given by the second target. */
const second = discounted(SECOND, { ...theirs, subtypes: ['Angel'] }, fight);

function board(
  spell: CardDefinition,
  forests: number,
  own: readonly string[],
  opposing: readonly string[],
): ScenarioGame {
  return scenario()
    .seat(0)
    .define(spell)
    .hand(spell.name)
    .battlefield(...Array.from({ length: forests }, () => 'Forest'), ...own)
    .library(...LIBRARY)
    .seat(1)
    .battlefield(...opposing)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();
}

const castable = (g: ScenarioGame): boolean =>
  g.legalActions(0).some((a) => a.kind === 'castSpell');

/** The ids offered for each slot of the target question. */
function offered(g: ScenarioGame): string[][] {
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
  return d.specs.map((s) => s.legal.map((t) => (t.kind === 'object' ? t.id : `seat ${t.seat}`)));
}

describe('a spell that costs less for some of its targets', () => {
  test('with no target that gives the discount it is not castable on the discounted mana', () => {
    // Vanilla 3/3 is a legal target, but no Bear: one Forest does not pay {2}{G}.
    expect(castable(board(stomp, 1, [VANILLA], [ANGEL]))).toBe(false);
  });

  test('a target of the right kind on the wrong side does not give the discount', () => {
    expect(castable(board(stomp, 1, [VANILLA], [BEARS]))).toBe(false);
  });

  test('with such a target it is castable, and only that target is offered', () => {
    const g = board(stomp, 1, [BEARS, VANILLA], [ANGEL]);
    expect(castable(g)).toBe(true);
    g.act(0).cast(STOMP);
    expect(offered(g)).toEqual([[g.id(BEARS)], [g.id(ANGEL)]]);
    const refused = applyAction(g.state, 0, {
      kind: 'chooseTargets',
      targets: [
        { kind: 'object', id: g.id(VANILLA), specId: 't1' },
        { kind: 'object', id: g.id(ANGEL), specId: 't2' },
      ],
    });
    expect(refused.ok, 'a target that cannot be paid for').toBe(false);
    g.act(0).chooseTargets(BEARS, ANGEL);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('with the full cost in mana every legal target is offered, whether or not it gives the discount', () => {
    const g = board(stomp, 3, [BEARS, VANILLA], [ANGEL]);
    g.act(0).cast(STOMP);
    expect(offered(g)[0]).toHaveLength(2);
    g.act(0).chooseTargets(VANILLA, ANGEL);
    expect(g.state.casting?.totalCost).toEqual(['2', 'G']);
  });

  test('the discount may come from the second target: that slot is the one restricted', () => {
    expect(castable(board(second, 1, [VANILLA], [BEARS]))).toBe(false);
    const g = board(second, 1, [VANILLA], [BEARS, ANGEL]);
    expect(castable(g)).toBe(true);
    g.act(0).cast(SECOND);
    expect(offered(g)).toEqual([[g.id(VANILLA)], [g.id(ANGEL)]]);
    g.act(0).chooseTargets(VANILLA, ANGEL);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
  });

  test('a modal spell is looked at with the targets of its modes, before a mode is chosen', () => {
    const modal = discounted(
      MODAL,
      { ...mine, subtypes: ['Bear'] },
      {
        spell: {
          chooseModes: { min: 1, max: 1 },
          modes: [
            {
              text: 'Destroy target creature you control.',
              targets: [{ id: 'm1', what: { kind: 'object', filter: mine } }],
              effect: { kind: 'destroy', objects: { kind: 'target', id: 'm1' } },
            },
            {
              text: 'You draw a card.',
              effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
            },
          ],
        },
      },
    );
    expect(castable(board(modal, 1, [VANILLA], []))).toBe(false);
    expect(castable(board(modal, 1, [BEARS], []))).toBe(true);
  });
});
