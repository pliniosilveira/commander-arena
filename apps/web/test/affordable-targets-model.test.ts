/**
 * The target question of a spell that can be paid for only with some targets (CR 601.2c, 601.2h, `TargetsDecision.affordable`): Confirm stays off, and says why, until the chosen
 * targets leave a cost the player can pay. The card is SYNTHETIC.
 */
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { buildModel, type Controller } from '../src/ui/decisions/model';
import { initialUi } from '../src/ui/decisions/ui-state';

const ctl: Controller = { act: () => {}, update: () => {}, openChooser: () => {} };

const HUNT: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Bear Hunt',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Bear Hunt',
      manaCost: ['2', 'G'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        'This spell costs {2} less to cast if it targets a Bear. Destroy up to two target creatures your opponents control.',
      abilities: [
        {
          kind: 'static',
          static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
          condition: {
            kind: 'spellTargets',
            filter: { zone: 'battlefield', types: ['creature'], subtypes: ['Bear'] },
          },
        },
      ],
      spell: {
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
            },
            min: 0,
            max: 2,
          },
        ],
        effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
      },
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

const table = (forests: number) => {
  const g = scenario()
    .define(HUNT)
    .seat(0)
    .hand(HUNT.name)
    .battlefield(...Array.from({ length: forests }, () => 'Forest'))
    .library('Forest', { count: 4 })
    .seat(1)
    .battlefield('Grizzly Bears', 'Serra Angel', 'Giant Spider')
    .library('Forest', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(HUNT.name);
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
  return { g, d };
};

function confirmWith(forests: number, names: readonly string[]) {
  const { g, d } = table(forests);
  const targets = names.map((name) => ({ kind: 'object' as const, id: g.id(name), specId: 't1' }));
  const { buttons } = buildModel(g.view(0), d, { ...initialUi(d), targets }, ctl).bar;
  const confirm = buttons.find((b) => b.label === 'Confirm');
  return { disabled: confirm?.disabled ?? false, hint: confirm?.hint ?? null };
}

test('targets that cannot be paid for keep Confirm off, with the reason', () => {
  const off = { disabled: true, hint: 'You cannot pay with these targets: choose others' };
  expect(confirmWith(1, ['Serra Angel'])).toEqual(off);
  expect(confirmWith(1, ['Serra Angel', 'Giant Spider'])).toEqual(off);
});

test('with the target that gives the discount, or the mana for the full cost, Confirm is on', () => {
  const on = { disabled: false, hint: null };
  expect(confirmWith(1, ['Grizzly Bears'])).toEqual(on);
  expect(confirmWith(1, ['Grizzly Bears', 'Serra Angel'])).toEqual(on);
  expect(confirmWith(3, ['Serra Angel', 'Giant Spider'])).toEqual(on);
});

test('targets that do not let the spell be cast now keep Confirm off, with that reason', () => {
  const ambush: CardDefinition = {
    ...HUNT,
    name: 'SYNTHETIC Bear Ambush',
    faces: HUNT.faces.map((face) => ({
      ...face,
      name: 'SYNTHETIC Bear Ambush',
      abilities: [
        {
          kind: 'static',
          static: { kind: 'castAsThoughFlash', spells: { kind: 'this' } },
          condition: { kind: 'spellTargets', filter: { commander: true } },
        },
      ],
    })),
  };
  const g = scenario()
    .define(ambush)
    .seat(0)
    .hand(ambush.name)
    .battlefield('Forest', 'Forest', 'Forest')
    .library('Forest', { count: 4 })
    .seat(1)
    .battlefield('Isamaru, Hound of Konda', { commander: true })
    .battlefield('Serra Angel')
    .library('Forest', { count: 4 })
    .at('precombatMain', { active: 1, priority: 0 })
    .build();
  g.act(0).cast(ambush.name);
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`asked ${d?.kind}`);
  const confirm = (...names: string[]) => {
    const targets = names.map((n) => ({ kind: 'object' as const, id: g.id(n), specId: 't1' }));
    const { buttons } = buildModel(g.view(0), d, { ...initialUi(d), targets }, ctl).bar;
    const found = buttons.find((b) => b.label === 'Confirm');
    return { disabled: found?.disabled ?? false, hint: found?.hint ?? null };
  };
  expect(confirm('Serra Angel')).toEqual({
    disabled: true,
    hint: 'These targets do not let you cast it now: choose others',
  });
  expect(confirm('Serra Angel', 'Isamaru, Hound of Konda')).toEqual({
    disabled: false,
    hint: null,
  });
});
