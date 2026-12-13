// Fallout deck (issue 139), Inventory Management and Codsworth, Handy Helper: the two ways to move the Auras and Equipment you control, read through the whole pipeline: the real lines, the
// nodes they lower to and the near misses the grammar must not read.
// The engine runs the nodes in packages/engine/test/scenario-xx-for-each-attach.test.ts (forEachObject) and scenario-xx-attach-target-aura-equipment.test.ts (the activated ability).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('"For each Aura and Equipment you control, you may attach it to a creature you control." (CR 608.2c, 701.3a)', () => {
  const line =
    'For each Aura and Equipment you control, you may attach it to a creature you control.';

  test('the real second line of Inventory Management', () => {
    const { spell } = readAll(`Split second\n${line}`, 'instant');
    expect(spell?.effect).toMatchObject({
      kind: 'forEachObject',
      objects: {
        kind: 'each',
        filter: {
          zone: 'battlefield',
          controller: 'you',
          anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
        },
      },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'chooseObjects', count: 1 },
          { kind: 'attach', object: { kind: 'moved' }, to: { kind: 'chosen' } },
        ],
      },
    });
  });

  test.each([
    [line.replace('Aura and Equipment', 'Equipment')],
    [line.replace('Aura and Equipment', 'Aura')],
    [line.replace('you may attach', 'attach')],
    [line.replace('a creature you control.', 'target creature you control.')],
    [line.replace('a creature you control.', 'a creature.')],
    [line.replace('a creature you control.', 'a creature an opponent controls.')],
    [line.replace('you control, ', '')],
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'instant').stoppedAt).toBeDefined();
  });
});

describe('"{T}: Attach target Aura or Equipment you control to target creature you control. Activate only as a sorcery." (CR 701.3, 602.5d)', () => {
  const line =
    '{T}: Attach target Aura or Equipment you control to target creature you control. Activate only as a sorcery.';

  test('the real third line of Codsworth, Handy Helper', () => {
    const [ability] = readAll(line, 'creature').abilities;
    expect(ability).toEqual({
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              controller: 'you',
              anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
            },
          },
        },
        {
          id: 't2',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
        },
      ],
      effect: {
        kind: 'attach',
        object: { kind: 'target', id: 't1' },
        to: { kind: 'target', id: 't2' },
      },
      timing: 'sorcery',
    });
  });

  test.each([
    [line.replace('Aura or Equipment', 'creature')],
    [line.replace('Aura or Equipment', 'Aura or creature')],
    [line.replace('target creature you control. ', 'each creature you control. ')],
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature').stoppedAt).toBeDefined();
  });
});

describe('returning Auras and Equipment from the graveyard (CR 115.1, 303.4f, 701.3a)', () => {
  const orEquipment = {
    zone: 'graveyard',
    controller: 'you',
    anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
  };

  test('the real enters-or-dies line of Super Mutant Scavenger', () => {
    const { abilities } = readAll(
      'Trample\nWhen this creature enters or dies, return up to one target Aura or Equipment card from your graveyard to your hand.',
      'creature',
    );
    expect(abilities.slice(1)).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield' },
        targets: [{ what: { kind: 'object', filter: orEquipment }, min: 0, max: 1 }],
        effect: { kind: 'moveToZone', to: 'hand' },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'dies' },
        targets: [{ what: { kind: 'object', filter: orEquipment }, min: 0, max: 1 }],
        effect: { kind: 'moveToZone', to: 'hand' },
      },
    ]);
  });

  test('the real first mode of Brotherhood Outcast', () => {
    const [ability] = readAll(
      'When this creature enters, choose one —\n• Return target Aura or Equipment card with mana value 3 or less from your graveyard to the battlefield.\n• Put a shield counter on target creature. (If it would be dealt damage or destroyed, remove a shield counter from it instead.)',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      modes: [
        {
          targets: [
            {
              what: {
                kind: 'object',
                filter: { ...orEquipment, manaValue: { cmp: 'atMost', value: 3 } },
              },
            },
          ],
          effect: { kind: 'moveToZone', to: 'battlefield', controller: 'you' },
        },
        { effect: { kind: 'addCounters', counter: 'shield' } },
      ],
    });
  });

  test('the real enters line of Pre-War Formalwear', () => {
    const [ability] = readAll(
      'When this Equipment enters, return target creature card with mana value 3 or less from your graveyard to the battlefield and attach this Equipment to it.',
      'artifact',
      ['Equipment'],
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'moveToZone', to: 'battlefield' },
          { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
        ],
      },
    });
  });

  test('the real enters line of Dogmeat, Ever Loyal', () => {
    const [ability] = readAll(
      'When this creature enters, mill five cards, then return an Aura or Equipment card from your graveyard to your hand.',
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill', count: 5 },
          { kind: 'moveToZone', to: 'hand', objects: { kind: 'choose' } },
        ],
      },
    });
  });

  test.each([
    [
      'When this creature enters, return up to one target Aura or Equipment card from a graveyard to your hand.',
    ],
    [
      'When this creature enters, return up to one target Aura or Equipment card from your graveyard to the battlefield attached to it and draw a card.',
    ],
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    const parsed = dropped(text, 'creature');
    expect(parsed.stoppedAt).toBeDefined();
  });
});
