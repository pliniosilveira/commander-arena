/**
 * The power and toughness of a permanent against the printed ones (`printed-pt.ts`): which numbers are higher or lower, and where the
 * printed ones come from (a deck's stored card, a token's definition). What the app cannot know is never compared. SYNTHETIC cards.
 */
import type { StoredCard } from '@commander-arena/cards';
import type { ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { setGameImages, storedPrintedPt } from '../src/ui/board/deck-images';
import { printedPtOf, ptAgainstPrinted, ptChange } from '../src/ui/board/printed-pt';

type Face = { name: string; power: string | null; toughness: string | null };

const card = (faces: readonly Face[]): StoredCard =>
  ({
    name: faces.map((f) => f.name).join(' // '),
    faces: faces.map((f) => ({ ...f, imageUris: null })),
  }) as unknown as StoredCard;

function creature(over: Partial<ObjectView> = {}): ObjectView {
  return {
    id: 'o1',
    owner: 0,
    controller: 0,
    zone: 'battlefield',
    name: 'SYNTHETIC Bear',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    power: 2,
    toughness: 2,
    oracleText: '',
    tapped: false,
    damage: 0,
    counters: {},
    isCommander: false,
    summoningSick: false,
    isToken: false,
    keywords: [],
    protector: null,
    support: 'supported',
    targets: [],
    ...over,
  } as ObjectView;
}

const tokenDefinition = (name: string, power: number, toughness: number) =>
  ({
    name,
    types: ['creature'],
    subtypes: ['Elf', 'Warrior'],
    colors: ['G'],
    oracleText: '',
    keywords: [],
    abilities: [],
    power,
    toughness,
  }) as unknown as NonNullable<ObjectView['tokenDefinition']>;

const bear = card([{ name: 'SYNTHETIC Bear', power: '2', toughness: '2' }]);

describe('ptChange', () => {
  test('a number is up, down or the same against the printed one', () => {
    expect(ptChange(4, '4')).toBe('same');
    expect(ptChange(5, '4')).toBe('up');
    expect(ptChange(3, '4')).toBe('down');
    expect(ptChange(0, '-1')).toBe('up');
  });

  test('a printed value that is not a plain number is never compared', () => {
    expect(ptChange(3, '*')).toBe('same');
    expect(ptChange(2, '1+*')).toBe('same');
    expect(ptChange(1, '')).toBe('same');
  });
});

describe('storedPrintedPt', () => {
  test('the printed values of a card, by the seat whose deck stores it', () => {
    setGameImages([[bear], []]);
    expect(storedPrintedPt('SYNTHETIC Bear', 0, 0)).toEqual({ power: '2', toughness: '2' });
    expect(storedPrintedPt('SYNTHETIC Bear', 1, 0)).toBeNull();
    expect(storedPrintedPt('SYNTHETIC Wolf', 0, 0)).toBeNull();
  });

  test('each face has its own, and a face with none (a land) has none', () => {
    setGameImages([
      [
        card([
          { name: 'SYNTHETIC Villager', power: '1', toughness: '3' },
          { name: 'SYNTHETIC Beast', power: '5', toughness: '5' },
        ]),
        card([{ name: 'SYNTHETIC Grove', power: null, toughness: null }]),
      ],
    ]);
    expect(storedPrintedPt('SYNTHETIC Villager', 0, 0)).toEqual({ power: '1', toughness: '3' });
    expect(storedPrintedPt('SYNTHETIC Villager', 0, 1)).toEqual({ power: '5', toughness: '5' });
    expect(storedPrintedPt('SYNTHETIC Grove', 0, 0)).toBeNull();
  });
});

describe('printedPtOf', () => {
  test("a card's are those stored with its owner's deck", () => {
    setGameImages([[bear], []]);
    expect(printedPtOf(creature())).toEqual({ power: '2', toughness: '2' });
    // The opponent's deck does not store the card: the app does not know what it prints.
    expect(printedPtOf(creature({ owner: 1 }))).toBeNull();
  });

  test('a transformed permanent is compared with its back face', () => {
    const faces = [
      { name: 'SYNTHETIC Villager', power: '1', toughness: '3' },
      { name: 'SYNTHETIC Beast', power: '5', toughness: '5' },
    ];
    setGameImages([[card(faces)]]);
    const back = creature({
      name: 'SYNTHETIC Beast',
      face: 1,
      layout: 'transform',
      faces: faces.map((f) => ({ name: f.name })) as unknown as NonNullable<ObjectView['faces']>,
    });
    expect(printedPtOf(back)).toEqual({ power: '5', toughness: '5' });
  });

  test("a token's are those of its definition, while it still is that token", () => {
    setGameImages([[], []]);
    const token = creature({
      name: 'Elf Warrior',
      isToken: true,
      tokenDefinition: tokenDefinition('Elf Warrior', 1, 1),
    });
    expect(printedPtOf(token)).toEqual({ power: '1', toughness: '1' });
    // It became a copy of something else: its definition no longer says what it would print.
    expect(printedPtOf({ ...token, name: 'SYNTHETIC Bear' })).toBeNull();
    // A token the view gives no definition for.
    expect(printedPtOf(creature({ name: 'Elf Warrior', isToken: true }))).toBeNull();
  });

  test('a face-down permanent and a melded one are never compared', () => {
    setGameImages([[bear], []]);
    expect(printedPtOf(creature({ faceDown: true, faceDownBy: 'morph' }))).toBeNull();
    expect(
      printedPtOf(creature({ meld: {} as unknown as NonNullable<ObjectView['meld']> })),
    ).toBeNull();
  });

  test('a leveler with level counters is not compared: its card prints the numbers of each level', () => {
    setGameImages([[bear], []]);
    expect(printedPtOf(creature({ counters: { level: 2 } }))).toBeNull();
    expect(printedPtOf(creature({ counters: { '+1/+1': 2 } }))).toEqual({
      power: '2',
      toughness: '2',
    });
  });
});

describe('ptAgainstPrinted', () => {
  test('says which numbers differ, and nothing when none does', () => {
    setGameImages([[bear], []]);
    expect(ptAgainstPrinted(creature())).toBeNull();
    expect(ptAgainstPrinted(creature({ power: 4 }))).toEqual({
      printed: { power: '2', toughness: '2' },
      power: 'up',
      toughness: 'same',
    });
    expect(ptAgainstPrinted(creature({ power: 1, toughness: 5 }))).toEqual({
      printed: { power: '2', toughness: '2' },
      power: 'down',
      toughness: 'up',
    });
  });

  test('a printed star is left alone and the other number is still compared', () => {
    setGameImages([[card([{ name: 'SYNTHETIC Bear', power: '*', toughness: '4' }])]]);
    expect(ptAgainstPrinted(creature({ power: 7, toughness: 4 }))).toBeNull();
    expect(ptAgainstPrinted(creature({ power: 7, toughness: 6 }))).toEqual({
      printed: { power: '*', toughness: '4' },
      power: 'same',
      toughness: 'up',
    });
  });

  test('only a creature on the battlefield is compared', () => {
    setGameImages([[bear], []]);
    expect(ptAgainstPrinted(creature({ power: 4, zone: 'hand' }))).toBeNull();
    expect(ptAgainstPrinted(creature({ power: null, toughness: null }))).toBeNull();
    expect(ptAgainstPrinted(creature({ power: 4, owner: 1 }))).toBeNull();
  });
});
