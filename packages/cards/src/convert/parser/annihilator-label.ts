/**
 * "~ has annihilator X, where X is the number of +1/+1 counters on it." (Ulamog, the Defiler). CR 702.86a says what annihilator N is: a triggered ability of the creature's attack,
 * so the line is read as that ability with X counted as it resolves (the permanent as it is or as it last was). Read in the face reader, as it names a keyword whose number is not
 * printed on it; nothing else (another counter, another keyword, another count) is read.
 */
const VARIABLE_ANNIHILATOR =
  /^~ has annihilator X, where X is the number of \+1\/\+1 counters on (?:it|~)\.$/iu;

/** The ability text the line stands for, or null when the line is not it. */
export function variableAnnihilatorText(line: string): string | null {
  return VARIABLE_ANNIHILATOR.test(line)
    ? 'Whenever ~ attacks, defending player sacrifices X permanents, where X is the number of +1/+1 counters on ~.'
    : null;
}
