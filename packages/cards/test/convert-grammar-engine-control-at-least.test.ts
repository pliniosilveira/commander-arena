// "~ has indestructible as long as you control at least two other Merfolk." (CR 611.3a, 702.12b, 109.1): "at least N" says what "N or more" does, and "other" leaves out the permanent itself.
// A creature named SYNTHETIC (the wording is that of the real card) goes through the grammar and is played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { readAll } from './parser-p5-helpers';

const LINE = '~ has indestructible as long as you control at least two other Merfolk.';
const LORD = parsed('SYNTHETIC Merfolk Sovereign', 'Legendary Creature — Merfolk Noble', LINE, {
  manaCost: '{3}{U}',
  power: '3',
  toughness: '3',
  colors: ['U'],
});
const MERFOLK = parsed('SYNTHETIC Plain Merfolk', 'Creature — Merfolk Wizard', '', {
  manaCost: '{1}{U}',
  power: '1',
  toughness: '1',
  colors: ['U'],
});

test('the line reads as a conditional keyword', () => {
  expect(readAll(LINE.replace('~', 'SYNTHETIC Card'), 'creature').abilities).toMatchObject([
    {
      kind: 'static',
      condition: {
        kind: 'controlsAtLeast',
        count: 2,
        filter: { subtypes: ['Merfolk'], other: true },
      },
      static: { kind: 'grantKeyword', keyword: { kind: 'indestructible' } },
    },
  ]);
});

describe('played', () => {
  const keywordsWith = (count: number) => {
    const g = scenario()
      .define(LORD)
      .define(MERFOLK)
      .seat(0)
      .battlefield(LORD.name)
      .battlefield(MERFOLK.name, { count })
      .seat(1)
      .build();
    return g.view(0).battlefield.find((o) => o.name === LORD.name)?.keywords ?? [];
  };

  test('two other Merfolk: indestructible', () => {
    expect(keywordsWith(2)).toContain('indestructible');
  });

  test('one other Merfolk is too few; the Merfolk itself does not count', () => {
    expect(keywordsWith(1)).not.toContain('indestructible');
  });

  test('Merfolk of an opponent do not count', () => {
    const g = scenario()
      .define(LORD)
      .define(MERFOLK)
      .seat(0)
      .battlefield(LORD.name)
      .seat(1)
      .battlefield(MERFOLK.name, { count: 2 })
      .build();
    const kws = g.view(0).battlefield.find((o) => o.name === LORD.name)?.keywords ?? [];
    expect(kws).not.toContain('indestructible');
  });
});
