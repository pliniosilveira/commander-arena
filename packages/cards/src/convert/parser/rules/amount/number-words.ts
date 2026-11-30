import { DIGITS } from '../registry';

/** The number words of Oracle text: one to twenty (stage P28: "thirteen tapped Zombie tokens"). */
export const NUMBER_WORDS = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
] as const;

/** What a whole number (`quantity`: digits, a number word, "one hundred") can start with, as `leading` entries. */
export const NUMBER_LEADING: readonly string[] = [DIGITS, ...NUMBER_WORDS];
