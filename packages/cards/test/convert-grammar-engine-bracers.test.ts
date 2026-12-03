// Battlemage's Bracers: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through
// applyAction. Pins: CR 602.2 and 605.1a (an activated ability that uses the stack triggers it, a mana ability never does), CR 603.2 and 603.4 (the trigger resolves above the ability
// that caused it, "if it isn't a mana ability"), CR 301.5a (equipped creature: only the permanent the Equipment is attached to), CR 118.3 (an optional payment that cannot be made),
// CR 707.10 and 707.10c (a copy of an activated ability has its X and its targets, is controlled by the player who has it put on the stack, may be aimed anew, and is not activated).
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BRACERS = "Battlemage's Bracers";
const NEEDLE = 'SYNTHETIC Needle Rogue'; // {T}: 1 damage to target creature
const CANNON = 'SYNTHETIC X Cannon'; // {X},{T}: X damage to target creature
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');
const bracers = real(BRACERS);

const defined = (seats = 2) =>
  scenario({ seats }).define(bracers).define(syntheticCard(NEEDLE)).define(syntheticCard(CANNON));

/** Seat 0 has the Bracers on `equipped` and `lands` Mountains; seat 1 has `bears` Grizzly Bears. */
function board(equipped: string, lands: number, bears = 2) {
  let b = defined()
    .seat(0)
    .library(...LIBRARY);
  b = b.battlefield(equipped, { label: 'host' });
  b = b.battlefield(BRACERS, { attachedTo: 'host' });
  for (let i = 0; i < lands; i += 1) b = b.battlefield('Mountain');
  b = b.battlefield(NEEDLE, { label: 'other' });
  b = b.seat(1).library(...LIBRARY);
  for (let i = 0; i < bears; i += 1) b = b.battlefield(BEARS);
  return b.at('precombatMain', { active: 0 }).build();
}

describe("Battlemage's Bracers", () => {
  test('valid, with haste for the equipped creature, the triggered ability and Equip {2}', () => {
    expect(validateCard(bracers)).toEqual([]);
    const abilities = bracers.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'triggered',
      trigger: { kind: 'activatesAbility', who: 'any', ofAttached: true },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana', symbols: ['1'] }],
        effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may' },
      },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached', types: ['creature'] },
        keyword: { kind: 'haste' },
      },
    });
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['2'] }] },
    });
  });

  test('ofAttached is true when present and not together with ofSource', () => {
    const face = bracers.faces[0];
    const trigger = face?.abilities.find((a) => a.kind === 'triggered');
    if (face === undefined || trigger === undefined) throw new Error('no trigger');
    const withTrigger = (extra: Record<string, unknown>) => ({
      ...bracers,
      faces: [
        {
          ...face,
          abilities: [{ ...trigger, trigger: { kind: 'activatesAbility', who: 'any', ...extra } }],
        },
      ],
    });
    expect(validateCard(withTrigger({ ofAttached: true }) as never)).toEqual([]);
    expect(validateCard(withTrigger({ ofAttached: false }) as never)).not.toEqual([]);
    expect(
      validateCard(withTrigger({ ofAttached: true, ofSource: { types: ['creature'] } }) as never),
    ).not.toEqual([]);
  });

  /** The trigger is on the stack above the ability and its question is open. */
  const asked = (g: ScenarioGame, ability: string): void => {
    g.expect.stack([`${ability} (ability)`, `${BRACERS} (ability)`].reverse());
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('confirmOptional');
    if (d?.kind !== 'confirmOptional') return;
    expect(d.purpose).toBe('mayPay');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['1'] }]);
  };

  test('paying {1} copies the ability: the effect happens twice, and the copy may keep its target (CR 707.10c)', () => {
    const g = board(NEEDLE, 1, 1);
    const mark = g.mark();
    g.act(0).activate('host', { targets: ['Grizzly Bears'] });
    asked(g, NEEDLE);
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('Grizzly Bears');
    g.expect.stack([`${NEEDLE} (ability)`, `${NEEDLE} (ability)`]);
    const events = g.eventsSince(mark);
    expect(events.filter((e) => e.kind === 'spellCopied')).toHaveLength(1);
    expect(events.filter((e) => e.kind === 'abilityActivated')).toHaveLength(1); // the copy is not activated
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 }); // 1 and 1 damage
    g.expect.tapped('Mountain'); // the {1} was paid
    g.expect.invariants();
  });

  test('the copy may be aimed at another target', () => {
    const g = board(NEEDLE, 1, 2);
    g.act(0).activate('host', { targets: ['Grizzly Bears[0]'] });
    asked(g, NEEDLE);
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('Grizzly Bears[1]');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 0 }); // one damage on each
    g.expect.invariants();
  });

  test('declining copies nothing and pays nothing', () => {
    const g = board(NEEDLE, 1, 2);
    g.act(0).activate('host', { targets: ['Grizzly Bears[0]'] });
    asked(g, NEEDLE);
    g.act(0).decline();
    g.expect.stack([`${NEEDLE} (ability)`]);
    g.expect.tapped('Mountain', false);
    g.expect.invariants();
  });

  test('with no mana to pay {1} nothing is asked and nothing is copied (CR 118.3)', () => {
    const g = board(NEEDLE, 0, 2);
    g.act(0).activate('host', { targets: ['Grizzly Bears[0]'] });
    g.expect.stack([`${NEEDLE} (ability)`, `${BRACERS} (ability)`].reverse());
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('the copy has the X of the ability', () => {
    const g = board(CANNON, 3, 1);
    g.act(0).activate('host', { x: 1, targets: ['Grizzly Bears'], pay: true });
    g.expect.stack([`${BRACERS} (ability)`, `${CANNON} (ability)`]);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 }); // 1 and 1: the copy has X = 1, not 0
    g.expect.invariants();
  });

  test('the copy does not trigger the Bracers again (it is not activated)', () => {
    const g = board(NEEDLE, 3, 2);
    g.act(0).activate('host', { targets: ['Grizzly Bears[0]'] });
    asked(g, NEEDLE);
    g.act(0).accept();
    g.act(0).payAuto();
    g.act(0).chooseTargets('Grizzly Bears[0]');
    g.expect.stack([`${NEEDLE} (ability)`, `${NEEDLE} (ability)`]);
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.stack([]);
  });

  test('a mana ability of the equipped creature does not trigger it (CR 605.1a)', () => {
    const g = board(ELVES, 1, 0);
    g.act(0).tapForMana('host');
    g.expect.stack([]);
  });

  test('an ability of a creature that is not equipped does not trigger it', () => {
    const g = board(ELVES, 1, 2);
    g.act(0).activate('other', { targets: ['Grizzly Bears[0]'] });
    g.expect.stack([`${NEEDLE} (ability)`]);
  });

  test('a creature controlled by an opponent: its controller activates, the Bracers controller pays and copies', () => {
    const g = defined(3)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BRACERS, { attachedTo: 'theirs' })
      .battlefield('Mountain')
      .battlefield(BEARS, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(NEEDLE, { label: 'theirs' })
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    const mark = g.mark();
    g.act(1).activate('theirs', { targets: ['mine'] });
    g.expect.stack([`${BRACERS} (ability)`, `${NEEDLE} (ability)`]);
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('mine');
    g.expect.stack([`${NEEDLE} (ability)`, `${NEEDLE} (ability)`]);
    expect(g.eventsSince(mark).filter((e) => e.kind === 'spellCopied')).toHaveLength(1);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.tapped('Mountain');
    g.expect.invariants();
  });

  test('the equipped creature has haste', () => {
    const g = board(NEEDLE, 0, 0);
    g.expect.derived('host', { keywords: ['haste'] });
  });
});
