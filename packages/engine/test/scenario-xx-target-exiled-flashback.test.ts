// "Return target exiled card with flashback you own to your hand." (Runic Repetition): a target in exile, read by the keywords the card has there and by its owner.
// Pins: CR 406.1 (exile is a zone; cards there are face up unless an effect says otherwise), CR 115.1 (targets), CR 108.3 (the owner of a card), CR 702.34a (flashback is a keyword ability
// of the card; an effect that gave it to a card in a graveyard no longer applies once the card has left the stack, so in exile only a card that prints it has it), CR 601.2c.
// Written to hold with three seats: the card another player owns is not a legal target. The spell is SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const REPEAT = 'SYNTHETIC Exile Recall'; // sorcery {2}{U}: return target exiled card with flashback you own to your hand
const STUDY = 'SYNTHETIC Flash Study'; // {1}{U} sorcery with flashback {4}{U}

const repeat = singleFaceCard({
  name: REPEAT,
  manaCost: ['2', 'U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Return target exiled card with flashback you own to your hand.',
  abilities: [],
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'exile', keywords: ['flashback'], ownedByYou: true },
        },
      },
    ],
    effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
  },
});

function board() {
  return scenario({ seats: 3 })
    .define(repeat)
    .seat(0)
    .hand(REPEAT)
    .exile(STUDY, { label: 'mine' })
    .exile('Lightning Bolt')
    .battlefield('Island', { count: 3 })
    .seat(1)
    .exile(STUDY, { label: 'theirs' })
    .seat(2)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
}

describe('the card is valid', () => {
  test('a target in exile with a keyword and an owner', () => {
    expect(validateCard(repeat).map((i) => i.message)).toEqual([]);
  });
});

describe('the target is an exiled card with flashback its caster owns (CR 406.1, 108.3, 702.34a)', () => {
  test('the caster own card with flashback is chosen and goes to their hand', () => {
    const g = board();
    g.act(0).cast(REPEAT).targets(['mine']).pay();
    g.passAll();
    g.expect.zone(STUDY, 'hand', { seat: 0 });
    g.expect.zone(STUDY, 'exile', { seat: 1 });
    g.expect.invariants();
  });

  test('a card without flashback, and one another player owns, are not legal targets', () => {
    for (const other of ['theirs', 'Lightning Bolt']) {
      const g = board();
      g.act(0).cast(REPEAT);
      g.expect.pending('targets', 0);
      expect(
        g.act(0).try.action({
          kind: 'chooseTargets',
          targets: [{ kind: 'object', id: g.id(other), specId: 't1' }],
        }).ok,
        other,
      ).toBe(false);
    }
  });

  test('with no such card in exile the spell cannot be cast', () => {
    const g = scenario({ seats: 3 })
      .define(repeat)
      .seat(0)
      .hand(REPEAT)
      .exile('Lightning Bolt')
      .battlefield('Island', { count: 3 })
      .seat(1)
      .exile(STUDY)
      .seat(2)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell')).toBe(false);
  });
});
