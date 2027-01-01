/**
 * Fixed panel at the left edge showing the pinned or hovered object in full (A19), as it is right
 * now: current power and toughness, damage, counters, keywords, tapped and combat state.
 *
 * Attached Auras and Equipment are listed in the details ("Attached to", "Attached"). A card with
 * more than one face (split, Adventure, double-faced) lists every face with the one that is up
 * marked (`FaceList`); the card above is the face that is up, back face included. "Affected by"
 * lists the permanents whose static abilities apply to it, with their rules text (`affectedBy`).
 * Not available from the engine's view yet, so not drawn (do not fake): the "modified" marker
 * against printed P/T and which abilities were lost.
 */
import type { ObjectId, ObjectView } from '@commander-arena/engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { activatedStackIds } from '../../game/activation';
import { alternativeBadge } from '../../game/alt-cost';
import { chosenLabel } from '../../game/chosen';
import { companionSeatOf, companionState } from '../../game/companion';
import { additionalCostChoiceText, additionalCostsText } from '../../game/cost-text';
import { designationKind } from '../../game/designations';
import { realCardOf } from '../../game/face-down-text';
import { controlFact } from '../../game/korvold-text';
import { laterFacts } from '../../game/later-text';
import type { RevealedCard } from '../../game/revealed-cards';
import { roomFacts } from '../../game/room-text';
import { midNameOf, seatNameOf, startNameOf, startPossessiveOf } from '../../game/seat-name';
import { typeChangeOf, typeChangeWords } from '../../game/type-changes';
import { castCostChanged, costsX, costText, symbolsText, withX } from '../decisions/cast-cost';
import { asFace, faceCostText, faceFacts, faceRole, otherFaceOf } from '../decisions/layouts';
import { chosenModeTexts } from '../decisions/modes-picker';
import { kickedWords, replicatedWords, splicedWords, typeLine } from '../format';
import { ManaCost } from '../mana';
import { CARD_SCALES, currentCardSize } from '../panels/card-size';
import { objectIndex } from '../panels/objects';
import { stackWording } from '../panels/stack-wording';
import { useApp, useDefinedPt, usePrintedTypes, useStaticNotes } from '../store-context';
import './board.css';
import { Art } from './art';
import { CardFace } from './CardFace';
import { copyKeptOf } from './copy-kept';
import { chipsOf } from './keywords';
import {
  combatRoles,
  findObject,
  isCrewedVehicle,
  previewChoice,
  roleText,
  seatLabel,
} from './resolve';

/**
 * Every face of a multi-face card, in the card's order: its role ("Front face", "Back face",
 * "Adventure", "Split, left half"), name, cost and type line, and the rules text; the face that is
 * up is marked "showing". For a split card outside the stack both halves are up together (CR 709.4).
 */
function FaceList({ object }: { object: ObjectView }) {
  const { faces, layout } = object;
  if (faces === undefined || layout === undefined) return null;
  const both = layout === 'split' && object.zone !== 'stack';
  return (
    <section className="board-preview-faces" aria-label="Faces">
      <ol>
        {faces.map((face, i) => {
          const current = both || object.face === i;
          return (
            <li
              key={face.name}
              className={current ? 'is-current' : undefined}
              aria-current={current ? 'true' : undefined}
              data-face={i}
            >
              <p className="board-preview-face-head">
                <span className="board-preview-face-role">{faceRole(layout, i, face)}</span>
                <b>{face.name}</b>
                {current && <span className="board-flag">showing</span>}
              </p>
              <p className="board-dim">
                {[faceCostText(face), typeLine(face)].filter((x) => x !== '').join(' · ')}
              </p>
              {face.oracleText === '' ? null : (
                <p className="board-preview-face-text">{face.oracleText}</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * What a melded permanent is made of (D-277, CR 701.42a, 712.4a): the two cards that represent it, each as its front face (the permanent itself has the characteristics
 * of the combined face, which the card above shows), with the cost, the type line and the rules text of each.
 */
export function MeldList({ object }: { object: ObjectView }) {
  if (object.meld === undefined) return null;
  return (
    <section className="board-preview-faces" aria-label="Melded from">
      <ol>
        {object.meld.components.map((face) => (
          <li key={face.name}>
            <p className="board-preview-face-head">
              <span className="board-preview-face-role">Melded from</span>
              <b>{face.name}</b>
            </p>
            <p className="board-dim">
              {[faceCostText(face), typeLine(face)].filter((x) => x !== '').join(' · ')}
            </p>
            {face.oracleText === '' ? null : (
              <p className="board-preview-face-text">{face.oracleText}</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function PreviewDetails({ object }: { object: ObjectView }) {
  const kept = copyKeptOf(object);
  const view = useApp((s) => s.snapshot?.view ?? null);
  const defined = useDefinedPt(object.id);
  const playRules = useStaticNotes(object.id);
  const printedTypes = usePrintedTypes(object.id);
  const typeChange = printedTypes === undefined ? null : typeChangeOf(object, printedTypes);
  const role = view === null ? undefined : combatRoles(view).get(object.id);
  const counters = Object.entries(object.counters).filter(
    ([name, n]) => n > 0 && !(name === 'lore' && object.finalChapter !== undefined),
  );
  const chips = chipsOf(object);
  const chosen = chosenLabel(object);
  const additionalCost = [
    additionalCostsText(object.additionalCosts),
    additionalCostChoiceText(object.additionalCostChoice),
  ]
    .filter((part) => part !== '')
    .join('; ');
  const paidCost =
    object.x !== undefined && object.manaCost?.includes('X') === true
      ? withX(object.manaCost, object.x)
      : null;
  const keywordChips = chips.filter((c) => !c.restriction);
  const restrictionChips = chips.filter((c) => c.restriction);
  const facts: string[] = [];
  const designation = designationKind(object.id);
  const companionSeat = companionSeatOf(object.id);
  if (companionSeat !== null && view !== null) {
    // SPEC 5.8, CR 702.139: the companion is outside the game; its owner may bring it into their hand once, for {3} (CR 116.2g).
    const brought = view.seats.find((s) => s.id === companionSeat)?.companion?.brought === true;
    const mine = companionSeat === view.viewer;
    facts.push(
      brought
        ? `${startPossessiveOf(companionSeat, view.viewer, view.seats.length)} companion was brought into the game: it is an ordinary card now`
        : `${startPossessiveOf(companionSeat, view.viewer, view.seats.length)} companion, outside the game (${companionState(false)}). ${
            mine ? 'You may bring it into your hand' : 'They may bring it into their hand'
          } once, for {3}`,
    );
  } else if (designation !== null && view !== null) {
    // D-243: the monarch and the Ring are no objects in a zone: say whose they are.
    const you = object.controller === view.viewer;
    facts.push(
      designation === 'monarch'
        ? `${you ? 'You are' : `${startNameOf(object.controller, view.viewer, view.seats.length)} is`} the monarch (CR 725.1)`
        : `The Ring has tempted ${midNameOf(object.controller, view.viewer, view.seats.length)} (CR 701.54c)`,
    );
  } else {
    if (view !== null)
      facts.push(
        `${seatLabel(view, object.controller)} control${object.controller === view.viewer ? '' : 's'} it`,
      );
    facts.push(object.zone === 'battlefield' ? 'On the battlefield' : `In ${object.zone}`);
  }
  const host =
    view === null || object.attachedTo === undefined ? null : findObject(view, object.attachedTo);
  // The permanents whose static abilities apply to it now (a lord, a Sliver that gives the others an ability), with their own rules text:
  // what the object has that its card does not say comes from one of them.
  const affecting =
    view === null
      ? []
      : (object.affectedBy ?? []).flatMap((id) => {
          const found = findObject(view, id);
          return found === null ? [] : [found];
        });
  const attached =
    view === null
      ? []
      : (object.attachments ?? []).flatMap((id) => {
          const found = findObject(view, id);
          return found === null ? [] : [found.name];
        });
  if (view !== null) {
    const taken = controlFact(object, {
      viewer: view.viewer,
      activeSeat: view.activeSeat,
      seatCount: view.seats.length,
      nameOf: (id) => findObject(view, id)?.name ?? null,
    });
    if (taken !== null) facts.push(taken);
  }
  // CR 303.4b (D-629): an Aura that enchants a player says whom.
  if (object.attachedToPlayer !== undefined && view !== null) {
    facts.push(`Enchants ${seatLabel(view, object.attachedToPlayer)} (CR 303.4b)`);
  }
  // CR 701.64b, 702.186b: a harnessed permanent has its ∞ ability.
  if (object.harnessed === true) facts.push('Harnessed: its ∞ ability is active (CR 702.186)');
  // CR 701.15 (D-639): a goaded creature says who goaded it; it attacks each combat if able, and not that player if able.
  if (object.goadedBy !== undefined) {
    const by =
      view === null
        ? ''
        : ` by ${object.goadedBy.map((seat) => seatLabel(view, seat)).join(' and ')}`;
    facts.push(`Goaded${by}: attacks each combat if able, another player if able (CR 701.15)`);
  }
  // Stalking Leonin: the player this permanent's controller chose secretly. The engine sends it to that player only, until it is revealed.
  if (object.secretChoice !== undefined && view !== null) {
    facts.push(
      object.secretChoice.revealed
        ? `Chose ${seatLabel(view, object.secretChoice.player)} (revealed)`
        : `You secretly chose ${seatLabel(view, object.secretChoice.player)}: only you can see this`,
    );
  }
  // CR 701.60 (suspect): the designation, with what it gives.
  if (object.suspected === true) {
    facts.push("Suspected: menace and can't block (CR 701.60)");
  }
  // CR 701.37b (monstrosity): the designation, which stays until the permanent leaves the battlefield.
  if (object.monstrous === true) facts.push('Monstrous (CR 701.37)');
  // CR 702.112b (renown): the same kind of designation.
  if (object.renowned === true) facts.push('Renowned (CR 702.112)');
  // CR 702.95b (D-286): the creature this one is paired with, while the pair stands (the engine says it only then).
  if (object.pairedWith !== undefined && view !== null) {
    const partner = findObject(view, object.pairedWith);
    facts.push(`Paired with ${partner === null ? 'another creature' : partner.name} (CR 702.95)`);
  }
  if (object.pairedPhasedOut === true) {
    facts.push('Paired, on hold: one of the two is phased out (CR 702.95, 702.26)');
  }
  // CR 716.2 (D-235): the level of a Class; its next level is gained with the level bar ability.
  if (object.level !== undefined) facts.push(`Class level ${object.level}`);
  if (object.tapped) facts.push('Tapped');
  if (object.summoningSick && object.types.includes('creature')) facts.push('Summoning sick');
  if (isCrewedVehicle(object)) facts.push('Crewed');
  if (object.isToken) facts.push('Token');
  facts.push(...faceFacts(object));
  // CR 701.40a, 701.40b (D-315): a face-down permanent says what made it face down and, to its controller, what turning it face up costs.
  if (object.faceDown === true && object.faceDownBy !== undefined) {
    facts.push(object.faceDownBy === 'manifest' ? 'Manifested: face down' : 'Face down');
    if (object.hiddenFace !== undefined) {
      facts.push(
        object.turnFaceUpCost === undefined
          ? 'It can’t be turned face up: its card is not a creature card with a mana cost'
          : object.turnFaceUpReturn !== undefined
            ? `You may turn it face up by returning ${object.turnFaceUpReturn === 1 ? 'a permanent' : `${object.turnFaceUpReturn} permanents`} to their owner's hand`
            : object.turnFaceUpSacrifice === true
              ? `You may turn it face up by sacrificing a permanent${object.turnFaceUpCost.length > 0 ? ` and paying ${object.turnFaceUpCost.map((c) => `{${c}}`).join('')}` : ''}`
              : `You may turn it face up for ${object.turnFaceUpCost.map((c) => `{${c}}`).join('') || '{0}'}`,
      );
    }
  }
  // CR 709.5c (Room): which halves are unlocked and which are locked, and what unlocking a locked half costs.
  facts.push(...roomFacts(object));
  if (view !== null) facts.push(...laterFacts(object, view.viewer, view.seats.length));
  const kicked = kickedWords(object);
  if (kicked !== null) facts.push(`${kicked.charAt(0).toUpperCase()}${kicked.slice(1)}`);
  const replicated = replicatedWords(object);
  if (replicated !== null)
    facts.push(`${replicated.charAt(0).toUpperCase()}${replicated.slice(1)}`);
  const spliced = splicedWords(object);
  if (spliced !== null) facts.push(`${spliced.charAt(0).toUpperCase()}${spliced.slice(1)}`);
  if (object.copy === true) facts.push('A copy of a spell: not a card');
  if (object.flashback === true) facts.push('Cast with flashback');
  if (object.free === true) facts.push('Cast without paying its mana cost');
  const alternative = alternativeBadge(object);
  if (alternative !== null) facts.push(alternative.fact);
  if (role !== undefined) facts.push(roleText(role));
  return (
    <dl className="board-preview-details">
      {printedTypes !== undefined && typeChange !== null && (
        // Issue 838: the card drawn is the printed one, so the type line an effect changed is written here.
        <>
          <dt>Type now</dt>
          <dd data-type-now>
            {typeLine(object)}. {typeChangeWords(typeChange)} (printed {typeLine(printedTypes)})
          </dd>
        </>
      )}
      {object.permanentCopy === true && object.faceDown !== true && (
        // The card drawn is the one with this name: what a copy effect made of it is written here (CR 707.2).
        <>
          <dt>Copy</dt>
          <dd data-copy-of>
            A copy of {object.copiedName ?? object.name}
            {kept !== null && kept.copiedCard !== null && (
              // The card above is the permanent's own: the one it copied is drawn here, so both are in sight (CR 707.9b).
              <Art
                name={kept.copiedCard}
                isToken={false}
                version="normal"
                className="board-preview-copied board-card-image"
              />
            )}
          </dd>
          <dt>Type now</dt>
          <dd data-copy-type>{typeLine(object)}</dd>
          {kept === null ? (
            object.oracleText === '' ? null : (
              <>
                <dt>Text now</dt>
                <dd className="board-preview-face-text" data-copy-text>
                  {object.oracleText}
                </dd>
              </>
            )
          ) : (
            <>
              <dt>Text now</dt>
              <dd data-copy-text>
                <ul className="board-preview-now">
                  {kept.name && (
                    <li data-kept="name" title="Kept: its own name">
                      {object.name}
                    </li>
                  )}
                  {object.oracleText === '' ? null : <li>{object.oracleText}</li>}
                  {kept.parts.map((part) => (
                    <li key={part.key} data-kept={part.key} title="Kept: not copied">
                      {part.full}
                    </li>
                  ))}
                </ul>
                <span className="board-dim">
                  Green: kept from its own card. The rest is copied.
                </span>
              </dd>
            </>
          )}
        </>
      )}
      {object.power !== null && object.toughness !== null && (
        <>
          <dt>Now</dt>
          <dd>
            {object.power}/{object.toughness}
            {object.damage > 0 ? `, ${object.damage} damage marked` : ''}
          </dd>
        </>
      )}
      {defined !== undefined && (
        <>
          <dt>Defined</dt>
          <dd data-defined-pt>
            {object.zone !== 'battlefield' && object.zone !== 'stack'
              ? `Printed ${defined.power ? '*' : object.power}/${defined.toughness ? '*' : object.toughness}. `
              : ''}
            {defined.text}
          </dd>
        </>
      )}
      {playRules !== undefined && (
        <>
          <dt>Rules in words</dt>
          <dd data-play-rules>{playRules.join(' ')}</dd>
        </>
      )}
      {object.power === null && object.printedPt !== undefined && (
        <>
          <dt>Printed</dt>
          <dd>
            {object.printedPt.power}/{object.printedPt.toughness}, only while it is a creature
          </dd>
        </>
      )}
      {object.power === null && object.damage > 0 && (
        <>
          <dt>Damage</dt>
          <dd>{object.damage} marked</dd>
        </>
      )}
      {chosen !== null && (
        <>
          <dt>{chosen.heading}</dt>
          <dd data-chosen>{chosen.short}</dd>
        </>
      )}
      {castCostChanged(object) && object.castCost !== undefined && (
        <>
          <dt>Cost now</dt>
          <dd data-cost-now>
            {costText(object.castCost)} (printed{' '}
            {symbolsText(object.faces?.[0]?.manaCost ?? object.manaCost ?? [])}). Commander tax and
            cost reductions are included.
          </dd>
        </>
      )}
      {chosenModeTexts(object) !== null && (
        <>
          <dt>Modes chosen</dt>
          <dd data-modes-chosen>{chosenModeTexts(object)?.join('; ')}</dd>
        </>
      )}
      {object.x !== undefined && (
        <>
          <dt>X</dt>
          <dd data-x-value>
            {object.x}
            {paidCost === null ? '' : ` (mana cost paid: ${symbolsText(paidCost)})`}
            {object.additionalCosts?.some((c) => c.kind === 'payXLife')
              ? `, ${object.x} life paid`
              : ''}
            {object.additionalCosts?.some((c) => c.kind === 'discardX')
              ? `, ${object.x} ${object.x === 1 ? 'card' : 'cards'} discarded`
              : ''}
          </dd>
        </>
      )}
      {costsX(object) && !castCostChanged(object) && object.castCost !== undefined && (
        <>
          <dt>Cost</dt>
          <dd data-x-cost>
            {costText(object.castCost ?? object.manaCost ?? [])}. You choose X as you cast it, up to
            what you can pay.
          </dd>
        </>
      )}
      {additionalCost !== '' && (
        <>
          <dt>Additional cost</dt>
          <dd data-additional-cost>{additionalCost}</dd>
        </>
      )}
      {counters.length > 0 && (
        <>
          <dt>Counters</dt>
          <dd>{counters.map(([name, n]) => `${n} ${name}`).join(', ')}</dd>
        </>
      )}
      {(object.regenerationShields ?? 0) > 0 && (
        <>
          <dt>Regeneration shield</dt>
          <dd data-regeneration-shield>
            {object.regenerationShields === 1
              ? '1 shield'
              : `${object.regenerationShields} shields`}
            . The next time it would be destroyed this turn, it is instead tapped, removed from
            combat and has its damage removed. It ends with the turn.
          </dd>
        </>
      )}
      {host !== null && (
        <>
          <dt>Attached to</dt>
          <dd>{host.name}</dd>
        </>
      )}
      {attached.length > 0 && (
        <>
          <dt>Attached</dt>
          <dd>{attached.join(', ')}</dd>
        </>
      )}
      {keywordChips.length > 0 && (
        <>
          <dt>Keywords</dt>
          <dd>{keywordChips.map((c) => c.full).join(', ')}</dd>
        </>
      )}
      {restrictionChips.length > 0 && (
        <>
          <dt>Restrictions</dt>
          <dd>{restrictionChips.map((c) => c.full).join(', ')}</dd>
        </>
      )}
      {affecting.length > 0 && (
        <>
          <dt>Affected by</dt>
          <dd data-affected-by>
            <ul className="preview-affecting">
              {affecting.map((source) => (
                <li key={source.id}>
                  <b>{source.name}</b>
                  {source.oracleText === '' ? null : `: ${source.oracleText.split('\n').join(' ')}`}
                </li>
              ))}
            </ul>
          </dd>
        </>
      )}
      <dt>State</dt>
      <dd>{facts.join('. ')}.</dd>
    </dl>
  );
}

/**
 * What the object on the stack says: for a triggered or activated ability what set it off and what it does, the
 * modes chosen and the targets (the stack panel's words, `stack-wording.ts`), so the card on top of the stack is
 * explained here and not only named.
 */
function StackWords({ object }: { object: ObjectView }) {
  const view = useApp((s) => s.snapshot?.view ?? null);
  const log = useApp((s) => s.log);
  const activated = useMemo(() => activatedStackIds(log), [log]);
  const index = useMemo(() => (view === null ? new Map() : objectIndex(view)), [view]);
  if (view === null || object.zone !== 'stack') return null;
  const w = stackWording(object, index, view.viewer, activated.has(object.id), view.seats.length);
  const lines: string[] = [];
  if (w.when !== null)
    lines.push(
      w.sayX(
        `${w.when}${w.gist === '' ? '' : `, ${w.gist.charAt(0).toLowerCase()}${w.gist.slice(1)}`}`,
      ),
    );
  if (w.does !== null) lines.push(w.sayX(w.does));
  if (w.monarchWords !== null) lines.push(w.monarchWords);
  if (w.modes !== null) lines.push(w.sayX(w.modes));
  if (w.targets.length > 0) lines.push(`Targets: ${w.shares ?? w.targets.join(', ')}`);
  if (lines.length === 0) return null;
  return (
    <section className="board-preview-stack" aria-label="On the stack" data-preview-stack-words>
      <p className="board-preview-face-head">
        <span className="board-preview-face-role">
          {w.triggered ? 'Triggered' : 'On the stack'}
        </span>
        <b>{object.name}</b>
      </p>
      {lines.map((line) => (
        <p key={line} className="board-preview-face-text">
          {line}
        </p>
      ))}
    </section>
  );
}

/** The cards a reveal showed (CR 701.20): who revealed them and from where, each with its printed card, cost, type line and text. */
function RevealedList({ cards }: { cards: readonly RevealedCard[] }) {
  const viewer = useApp((s) => s.snapshot?.view.viewer ?? null);
  const seatCount = useApp((s) => s.snapshot?.view.seats.length ?? 2);
  const first = cards[0];
  if (first === undefined) return null;
  const who =
    first.seat === viewer
      ? 'You reveal'
      : `${seatNameOf(first.seat, viewer ?? 0, seatCount)} reveals`;
  return (
    <div className="board-preview-revealed" data-preview-revealed>
      <div className="board-preview-bar">
        <span className="board-flag">Revealed. Esc clears</span>
      </div>
      <p className="board-preview-title">
        {who} from {first.from}
      </p>
      <ol>
        {cards.map((card) => (
          <li key={card.key}>
            {/* Issue 837: the printed card, as a hovered card shows it; the words under it stay for assistive technology and when it can't load. */}
            <Art
              name={card.name}
              isToken={false}
              owner={card.owner}
              version="normal"
              className="board-revealed-image"
            />
            <p className="board-preview-face-head">
              <b>{card.name}</b>
              <ManaCost cost={card.manaCost} />
            </p>
            <p className="board-dim">{typeLine(card)}</p>
            {card.oracleText === '' ? null : (
              <p className="board-preview-face-text">{card.oracleText}</p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Where the preview stands: at the left edge, or at the right edge while the pointer is in the strip
 * the panel would cover at the left, so it never hides what the player points at. The strip is the
 * panel's width (`--info-width` in styles.css, grown by the card size setting) and a margin.
 */
function previewSide(pointerX: number): 'left' | 'right' {
  const column = Math.min(380, Math.max(252, window.innerWidth * 0.16));
  const width = Math.min(window.innerWidth * 0.45, column * CARD_SCALES[currentCardSize()]);
  return pointerX < width + 32 ? 'right' : 'left';
}

/**
 * The card on top of the stack, shown inside the stack panel on the right (not at the left edge): its
 * picture, what it does on the stack, and its state. Nothing is drawn when the stack is empty or its top
 * is an ability with no card (the monarch's, the Ring's). A hover is the left panel's business.
 */
export function StackTopPreview({ asListItem = false }: { asListItem?: boolean }) {
  const view = useApp((s) => s.snapshot?.view ?? null);
  const log = useApp((s) => s.log);
  const activated = useMemo(() => activatedStackIds(log), [log]);
  const top = view?.stack.at(-1);
  if (view === null || top === undefined) return null;
  const object = previewChoice(view, null).id === top.id ? findObject(view, top.id) : null;
  if (object === null) return null;
  const real = realCardOf(object);
  const preview = (
    <aside
      className="board-preview board-preview-inline"
      aria-label="Card preview"
      aria-live="polite"
      data-preview-stack
    >
      <div className="board-preview-card" data-preview-id={object.id}>
        <CardFace object={real ?? object} variant="full" activated={activated.has(object.id)} />
      </div>
      <StackWords object={object} />
      <PreviewDetails object={object} />
      <FaceList object={object} />
      <MeldList object={object} />
    </aside>
  );
  // Inside the stack's list the aside needs a list item around it.
  return asListItem ? <li className="pnl-stack-preview">{preview}</li> : preview;
}

export function PreviewPanel() {
  // The last place of the pointer: each new card to show reads it, so the panel picks its side then.
  const pointerX = useRef(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerX.current = e.clientX;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);
  const hover = useApp((s) => s.hover);
  const dismissReveal = useApp((s) => s.dismissReveal);
  const dismissedStack = useApp((s) => s.preview.dismissedStack ?? null);
  const view = useApp((s) => s.snapshot?.view ?? null);
  const hoveredId = useApp((s) => s.preview.hovered);
  const revealed = useApp((s) => s.preview.revealed);
  const { id, source } =
    view === null ? { id: null, source: 'none' } : previewChoice(view, hoveredId, dismissedStack);
  const log = useApp((s) => s.log);
  const activated = useMemo(() => activatedStackIds(log), [log]);
  const object = view !== null && id !== null ? findObject(view, id) : null;
  // The card behind the viewer's own face-down permanent (D-315), or null.
  const real = object === null ? null : realCardOf(object);
  // The other face of a double-faced card in a hand, a graveyard or exile, which the player asked to see (`otherFaceOf`): the pointer is
  // on the card, not on the panel, so the key T (F is Full Control) asks for it as well as the button.
  const [flippedId, setFlippedId] = useState<ObjectId | null>(null);
  const other = object === null || real !== null ? null : otherFaceOf(object);
  const objectId = object?.id ?? null;
  // Another card in the panel shows its face up, and so does this card when it comes back. The panel hides for a moment as a lifted card
  // moves from under the pointer, so a gap with no card does not end the turn.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the id is the trigger, not a value read
  useEffect(() => {
    if (objectId !== null) setFlippedId((current) => (current === objectId ? current : null));
  }, [objectId]);
  useEffect(() => {
    if (other === null || objectId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 't' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      setFlippedId((current) => (current === objectId ? null : objectId));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [other, objectId]);
  // A tap on the preview closes it: it drops the hover and a reveal.
  const dismiss = () => {
    hover(null);
    dismissReveal();
  };
  // A reveal is read when the player holds no object (hovered) and nothing newer than it is on the stack.
  if (revealed.length > 0 && (source === 'none' || source === 'stack')) {
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: a tap closes the preview; Esc already does it from the keyboard
      <aside
        className="preview-panel board-preview"
        aria-label="Card preview"
        aria-live="polite"
        data-dismissable="true"
        onClick={dismiss}
      >
        <RevealedList cards={revealed} />
      </aside>
    );
  }
  // Nothing to read: the panel floats over the board, so it is not drawn at all.
  // The card on top of the stack is shown in the stack panel (`StackTopPreview`), not here.
  if (object === null || source === 'stack') return null;
  const flipped = other !== null && flippedId === object.id;
  const shown = flipped && other !== null ? asFace(object, other) : object;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a tap closes the preview; Esc already does it from the keyboard
    <aside
      className="preview-panel board-preview"
      aria-label="Card preview"
      aria-live="polite"
      data-side={typeof window === 'undefined' ? 'left' : previewSide(pointerX.current)}
      onClick={dismiss}
    >
      <div className="board-preview-bar">
        <span className="board-dim">Click closes</span>
        {other !== null && (
          <button
            type="button"
            className="board-preview-flip"
            data-preview-flip={flipped ? 'back' : 'front'}
            title="Show the other face of this card (key T)"
            onClick={(e) => {
              e.stopPropagation();
              setFlippedId(flipped ? null : object.id);
            }}
          >
            Show{' '}
            {faceRole(
              object.layout ?? 'transform',
              flipped ? (object.face ?? 0) : other,
            ).toLowerCase()}{' '}
            (T)
          </button>
        )}
      </div>
      {real !== null && (
        // CR 708.5 (D-315): the player who controls a face-down permanent may look at the card. The marker says what the others see.
        <p className="board-flag" data-preview-face-down>
          Face down. Only you can see this card; {object.name}, a {object.power}/{object.toughness}{' '}
          creature, is what everyone sees.
        </p>
      )}
      <div className="board-preview-card" data-preview-id={object.id}>
        <CardFace object={real ?? shown} variant="full" activated={activated.has(object.id)} />
      </div>
      <StackWords object={object} />
      <PreviewDetails object={object} />
      <FaceList object={object} />
      <MeldList object={object} />
    </aside>
  );
}
