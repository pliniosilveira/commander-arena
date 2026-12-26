/**
 * The decision overlays: modal ones (mulligan, discard, commander zone, damage) and the dock panels
 * that sit above the action bar (target list, attack targets, payment, mana color chooser).
 */
import {
  type Action,
  type AttackTarget,
  type DecisionHandlers,
  type GameView,
  handleDecision,
  type ObjectId,
  type PendingDecision,
} from '@commander-arena/engine';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from 'react';
import { turnUpPayDetail } from '../../game/face-down-text';
import { specialPayDetail } from '../../game/later-text';
import { unlockPayDetail } from '../../game/room-text';
import { ManaCost } from '../mana';
import { ThinkingStatus } from './ActionBar';
import { ArrangePanel } from './ArrangePanel';
import { AttackTargetDialog } from './AttackTargetDialog';
import { countAttackersAble, countAttackersAt, sendAttackers, setAttackTarget } from './attack';
import { attackTaxDetail, taxRows, taxRowText, taxRowWarning } from './attack-tax';
import { BarButtons } from './BarButtons';
import { blockCostRow, blockCostText, blockCostWarning, blockTaxDetail } from './block-tax';
import { CardNameDialog } from './CardNameDialog';
import { CardPickerPanel } from './CardPickerPanel';
import { toggleCard } from './cards';
import { targetsChosenAgain } from './chosen-attack';
import { commanderZoneDetail } from './commander-zone';
import { DamagePanel } from './DamagePanel';
import { Dialog } from './Dialog';
import { DrawOrderDialog } from './DrawOrderDialog';
import { DungeonDialog } from './DungeonDialog';
import { type DrawQuestion, drawQuestionOf } from './draw-order';
import { IntroScreen } from './IntroScreen';
import { LifePaidDialog } from './LifePaidDialog';
import { attackTargetLabel, myHand, nameOf, objectIndex, plural, sameAttackTarget } from './lookup';
import { MiniCard } from './MiniCard';
import { ModesDialog } from './ModesDialog';
import type { DecisionModel } from './model';
import { NamedOptionDialog } from './NamedOptionDialog';
import { OptionalDialog } from './OptionalDialog';
import { OptionDialog } from './OptionDialog';
import { OrderPanel } from './OrderPanel';
import { PartyDialog } from './PartyDialog';
import { PassingDamagePanel } from './PassingDamagePanel';
import { PayOptionsDialog } from './PayOptionsDialog';
import { PermanentPanel } from './PermanentPanel';
import { PilesDialog } from './PilesDialog';
import { ProliferatePanel } from './ProliferatePanel';
import { sacrificesWhenTapped } from './payment';
import { isProliferate } from './permanents-angels';
import { ReturnUnlessDrawDialog } from './ReturnUnlessDrawDialog';
import { TargetsPanel } from './TargetsPanel';
import { UntapDialog } from './UntapDialog';
import type { UiState } from './ui-state';
import { isUntapChoice } from './untap';
import { XDialog } from './XDialog';

export interface OverlayProps {
  readonly view: GameView;
  readonly pending: PendingDecision;
  readonly ui: UiState;
  readonly model: DecisionModel;
  readonly update: (change: (ui: UiState) => UiState) => void;
  /** Sends an action to the engine (the dialogs that draw their own choices answer with it). */
  readonly act: (action: Action) => void;
  readonly error: string | null;
  /** The screen before the opening hand is up: Start game moves on to the mulligan. */
  readonly intro?: { readonly onStart: () => void } | null;
  /** The trigger order and arrange (scry) dialogs can be closed to look at the board; the layer owns whether it is. */
  readonly orderDialog?: { readonly closed: boolean; readonly close: () => void };
  /**
   * While the player's answer is sent and the game has not replied (the AI may be deciding a long
   * time, Claude above all): who it waits for ("Waiting for Opponent 2"), shown under the buttons,
   * which `model` has locked. Null otherwise.
   */
  readonly waiting?: { readonly status: string; readonly planning: boolean } | null;
}

/** The waiting line of a dialog whose answer is in flight. */
function DialogWaiting({ waiting }: { waiting: OverlayProps['waiting'] }) {
  return waiting == null ? null : (
    <ThinkingStatus status={waiting.status} planning={waiting.planning} />
  );
}

const none = () => null;

export function Hand({
  view,
  ids,
  selected,
  onPick,
}: {
  view: GameView;
  ids: readonly ObjectId[];
  selected: readonly ObjectId[];
  onPick?: (id: ObjectId) => void;
}) {
  const cards = myHand(view).filter((o) => ids.includes(o.id));
  // Issue 48: whole cards in one row (`.dec-hand-grid` sizes them to fit, down to a smallest size, then
  // the row scrolls sideways). When the row is wider than the dialog it opens centred on the middle card (the 4th of 7), so a card is
  // cut off at each end and none is hidden. It centres again when the hand changes, not when a
  // card is picked.
  const row = useRef<HTMLDivElement>(null);
  const hand = cards.map((card) => card.id).join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: `hand` is what tells a new hand
  useLayoutEffect(() => {
    const box = row.current;
    const middle = box?.children[Math.floor((cards.length - 1) / 2)];
    if (box === null || middle === undefined) return;
    const at = box.getBoundingClientRect();
    const card = middle.getBoundingClientRect();
    box.scrollLeft += card.left + card.width / 2 - (at.left + at.width / 2);
  }, [hand]);
  return (
    <div
      className="dec-hand dec-hand-grid"
      ref={row}
      style={{ '--dec-hand-n': Math.max(1, cards.length) } as CSSProperties}
    >
      {cards.map((card) => (
        <MiniCard
          key={card.id}
          card={card}
          width="var(--card-w)"
          full
          selected={selected.includes(card.id)}
          onClick={onPick === undefined ? undefined : () => onPick(card.id)}
        />
      ))}
    </div>
  );
}

/**
 * The opening hand's dialog: a title, a line under it, the hand and whatever the caller puts below (the buttons of the
 * mulligan, or the list of who has decided for a player who waits, `OpeningWaitDialog`).
 */
export function OpeningHandDialog({
  view,
  ids,
  title = 'Your opening hand',
  sub,
  label = 'Opening hand',
  className = '',
  children,
}: {
  view: GameView;
  ids: readonly ObjectId[];
  title?: string;
  sub: ReactNode;
  label?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Dialog label={label} className={`dec-mulligan ${className}`} popup>
      <h2 className="dec-title">{title}</h2>
      <p className="dec-sub">{sub}</p>
      <Hand view={view} ids={ids} selected={[]} />
      {children}
    </Dialog>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return error === null ? null : (
    <p className="dec-error" role="alert">
      {error}
    </p>
  );
}

/** Centered modal overlays. Returns null for kinds that have none. */
export function ModalOverlay(props: OverlayProps): ReactNode {
  const { view, pending, ui, model, update, act } = props;
  const index = objectIndex(view);
  const handlers: DecisionHandlers<ReactNode> = {
    priority: none,
    targets: none,
    payMana: none,
    declareAttackers: none,
    declareBlockers: none,
    choosePermanent: (d) =>
      isUntapChoice(d) ? (
        <UntapDialog key={d.id} d={d} view={view} ui={ui} model={model} update={update} />
      ) : null,
    chooseCards: none,
    // A dialog that can be closed to look at the board; Confirm exists only inside it.
    orderTriggers: (d) =>
      props.orderDialog?.closed === true ? null : (
        <Dialog label="Trigger order" className="dec-order-dialog">
          <button
            type="button"
            className="dec-order-close dec-step"
            aria-label="Close to look at the board"
            title="Close to look at the board"
            onClick={props.orderDialog?.close}
          >
            ×
          </button>
          <h2 className="dec-title">{model.bar.prompt}</h2>
          <OrderPanel decision={d} index={index} ui={ui} update={update} />
          <p className="dec-sub">{model.bar.detail}</p>
          <BarButtons buttons={model.bar.buttons} />
        </Dialog>
      ),

    arrangeCards: (d) =>
      props.orderDialog?.closed === true ? null : (
        <ArrangePanel
          key={d.id}
          decision={d}
          view={view}
          ui={ui}
          model={model}
          update={update}
          close={props.orderDialog?.close}
        />
      ),

    mulligan: (d) => {
      if (props.intro) return <IntroScreen view={view} onStart={props.intro.onStart} />;
      const taken = view.seats[view.viewer]?.mulligans ?? 0;
      return (
        <OpeningHandDialog
          view={view}
          ids={d.hand}
          sub={
            <>
              {taken === 0 ? 'First hand.' : `Mulligans taken: ${taken}.`}{' '}
              {d.bottomCount === 0
                ? 'If you keep, no cards go to the bottom of your library.'
                : `If you keep, you put ${plural(d.bottomCount, 'card')} on the bottom of your library.`}
            </>
          }
        >
          <BarButtons buttons={model.bar.buttons} />
          <DialogWaiting waiting={props.waiting} />
          {d.canMulligan ? null : <p className="dec-sub">No more mulligans are possible.</p>}
        </OpeningHandDialog>
      );
    },

    mulliganBottom: (d) => (
      <Dialog label={model.bar.prompt} className="dec-mulligan" popup>
        <h2 className="dec-title">{model.bar.prompt}</h2>
        <p className="dec-sub dec-pick-hint">
          Click {d.count === 1 ? 'the card' : `${d.count} cards`} below to choose, then press
          Confirm.
        </p>
        <Hand
          view={view}
          ids={d.hand}
          selected={ui.cards}
          onPick={(id) =>
            update((u) => ({ ...u, cards: toggleCard(u.cards, d.hand, id, d.count) }))
          }
        />
        <p className="dec-sub">{model.bar.detail}</p>
        <BarButtons buttons={model.bar.buttons} />
        <DialogWaiting waiting={props.waiting} />
      </Dialog>
    ),

    discard: (d) => (
      <Dialog label={model.bar.prompt} className="dec-mulligan" popup>
        <h2 className="dec-title">{model.bar.prompt}</h2>
        <p className="dec-sub dec-pick-hint">
          Click {d.count === 1 ? 'the card' : `${d.count} cards`} below to choose, then press
          Confirm.
        </p>
        <Hand
          view={view}
          ids={d.hand}
          selected={ui.cards}
          onPick={(id) =>
            update((u) => ({ ...u, cards: toggleCard(u.cards, d.hand, id, d.count) }))
          }
        />
        <p className="dec-sub">{model.bar.detail}</p>
        <BarButtons buttons={model.bar.buttons} />
      </Dialog>
    ),

    commanderZone: (d) => (
      <Dialog label="Command zone" className="dec-small">
        <h2 className="dec-title">{model.bar.prompt}</h2>
        <p className="dec-sub">
          {commanderZoneDetail(
            nameOf(index, d.object),
            d.from,
            index.get(d.object)?.zone,
            index.get(d.object)?.meld,
          )}
        </p>
        <BarButtons buttons={model.bar.buttons} />
      </Dialog>
    ),

    confirmOptional: (d) => <OptionalDialog d={d} model={model} index={index} />,

    chooseOption: (d) =>
      // D-139 (CR 508.7): the attack target of a creature has its own dialog, not the creature-type picker.
      d.purpose === 'attackTarget' ? (
        <AttackTargetDialog key={d.id} d={d} view={view} act={act} />
      ) : d.purpose === 'dungeonRoom' || d.purpose === 'dungeon' ? (
        // CR 701.49: the room or the dungeon of a venture, each answer with its words and the dungeon card (issue 744).
        <DungeonDialog key={d.id} d={d} view={view} act={act} />
      ) : d.purpose === 'lifePaid' ? (
        // CR 119.4, 614.12: "As this artifact enters, pay any amount of life": a number from 0 to the life total, not a list of buttons.
        <LifePaidDialog key={d.id} d={d} act={act} />
      ) : d.purpose === 'cardName' || d.purpose === 'resolvingCardName' ? (
        // CR 201.2, 614.12a: "choose a nonland card name" is typed, with the names the game shows as suggestions.
        <CardNameDialog key={d.id} d={d} act={act} />
      ) : drawQuestionOf(d) !== null ? (
        // CR 616.1: the order of the replacement effects of one draw, one list with a switch for the optional ones (DrawOrderDialog.tsx).
        <DrawOrderDialog key={d.id} d={d} question={drawQuestionOf(d) as DrawQuestion} act={act} />
      ) : d.purpose === 'returnUnlessDraw' ? (
        // CR 101.4, 608.2d (Decoy Gambit): "you draw a card" or the return of the player's creature, with the choices made before.
        <ReturnUnlessDrawDialog key={d.id} d={d} view={view} act={act} />
      ) : d.purpose === 'pile' ? (
        // D-303 (CR 700.3): the two piles the other player made, with their cards.
        <PilesDialog key={d.id} d={d} view={view} act={act} />
      ) : d.purpose === 'option' ||
        d.purpose === 'eachPlayerOption' ||
        d.purpose === 'player' ||
        d.purpose === 'twoPlayers' ||
        d.purpose === 'twoColors' ||
        d.purpose === 'direction' ||
        d.purpose === 'cardType' ||
        d.purpose === 'effect' ||
        d.purpose === 'villainousChoice' ||
        d.purpose === 'riot' ||
        d.purpose === 'unleash' ||
        d.purpose === 'replacement' ||
        d.purpose === 'meldOrder' ||
        d.purpose === 'mutatePosition' ||
        d.purpose === 'protectionColor' ||
        d.purpose === 'resolvingColor' ||
        d.purpose === 'manaColor' ||
        d.purpose === 'resolvingValue' ||
        d.purpose === 'resolvingCounterKind' ||
        d.purpose === 'resolvingCounterChange' ||
        d.purpose === 'protectionCardType' ||
        d.purpose === 'resolvingCardType' ||
        d.purpose === 'counterPick' ||
        d.purpose === 'drawRevealKind' ||
        d.purpose === 'sector' ||
        d.purpose === 'vote' ? (
        // D-376 (CR 614.12a): "choose a card type" is a short list of buttons. D-151 (CR 614.12a, 702.155b): a name the card gives, or the chapter a Saga with read ahead starts with; D-175 (CR 608.2d): the
        // instruction an effect offers; D-191 (CR 616.1): which of several prevention effects to apply first to a damage event; D-194 (CR 701.38a): a vote.
        <NamedOptionDialog key={d.id} d={d} act={act} />
      ) : (
        <OptionDialog key={d.id} d={d} view={view} act={act} />
      ),

    chooseX: (d) => <XDialog key={d.id} d={d} ui={ui} model={model} update={update} act={act} />,

    chooseModes: (d) => (
      <ModesDialog key={d.id} d={d} ui={ui} model={model} update={update} index={index} />
    ),

    choosePayOptions: (d) => (
      <PayOptionsDialog key={d.id} d={d} view={view} ui={ui} model={model} update={update} />
    ),

    // CR 700.8d (Stick Together): the party is chosen in a dialog of its own.
    chooseParty: (d) => (
      <PartyDialog key={d.id} d={d} view={view} ui={ui} model={model} update={update} />
    ),

    // The division of combat damage is a dock panel, so the board stays visible (issue 92).
    assignDamage: none,
  };
  return handleDecision(pending, handlers);
}

/** Panels docked above the action bar. Returns null for kinds that have none. */
export function DockPanel(props: OverlayProps): ReactNode {
  const { view, pending, ui, update, error } = props;
  const index = objectIndex(view);
  const handlers: DecisionHandlers<ReactNode> = {
    priority: none,
    mulligan: none,
    mulliganBottom: none,
    discard: none,
    commanderZone: none,
    assignDamage: (d) => (
      <DamagePanel
        step={d.step}
        choices={d.choices}
        view={view}
        ui={ui}
        update={update}
        error={error}
      />
    ),
    confirmOptional: none,
    // The choice is a modal: a search box and a list of about 325 types do not fit the dock.
    chooseOption: none,
    chooseX: none,
    // The modes are a modal: their texts do not fit the dock.
    chooseModes: none,
    // The creatures, artifacts or graveyard cards are a modal: their cards do not fit the dock.
    choosePayOptions: none,
    // The party is a modal: a row of creatures for each type does not fit the dock.
    chooseParty: none,
    // The arrangement is a modal: card faces in two rows do not fit the dock.
    arrangeCards: none,

    // The untap step's checklist is a modal.
    choosePermanent: (d) =>
      isUntapChoice(d) ? null : isProliferate(d) ? (
        // Proliferate (CR 701.34a, D-149): permanents and players, any number, beside a table that stays clickable.
        <ProliferatePanel key={d.id} d={d} view={view} ui={ui} update={update} />
      ) : (
        <PermanentPanel decision={d} view={view} ui={ui} update={update} />
      ),

    chooseCards: (d) => <CardPickerPanel decision={d} view={view} ui={ui} update={update} />,

    // The order is a modal: see ModalOverlay.
    orderTriggers: none,

    targets: (d) => <TargetsPanel decision={d} view={view} ui={ui} update={update} />,

    payMana: (d) => {
      // "Sacrifice this token" names the source; "Sacrifice a Spirit" (D-222) names the permanent the player chose for it.
      const sacrifices = ui.taps.flatMap((t) =>
        t.sacrifice !== undefined
          ? [nameOf(index, t.sacrifice)]
          : sacrificesWhenTapped(index.get(t.object))
            ? [nameOf(index, t.object)]
            : [],
      );
      return (
        <section className="dec-panel dec-pay" aria-label="Payment">
          <h3 className="dec-panel-title">
            Cost <ManaCost cost={d.totalCost} />
          </h3>
          {d.purpose === 'attackTax' ? (
            <p className="dec-sub dec-left" data-attack-tax>
              {attackTaxDetail(d, index)}
            </p>
          ) : null}
          {d.purpose === 'blockTax' ? (
            <p className="dec-sub dec-left" data-block-tax>
              {blockTaxDetail(d, index)}
            </p>
          ) : null}
          {d.purpose === 'turnFaceUp' ? (
            <p className="dec-sub dec-left" data-turn-up-pay>
              {turnUpPayDetail(nameOf(index, d.source))}
            </p>
          ) : null}
          {d.purpose === 'unlockDoor' ? (
            <p className="dec-sub dec-left" data-unlock-pay>
              {unlockPayDetail(index.get(d.source), d.door ?? 0)}
            </p>
          ) : null}
          {d.purpose === 'suspend' || d.purpose === 'foretell' || d.purpose === 'plot' ? (
            <p className="dec-sub dec-left" data-special-pay>
              {specialPayDetail(
                d.purpose,
                nameOf(index, d.source),
                index.get(d.source),
                d.suspendX,
              )}
            </p>
          ) : null}
          <p className="dec-sub">
            {ui.taps.length === 0
              ? 'Click your glowing mana sources in the order to tap them. A source that costs mana (a Signet) goes after the sources that pay for it.'
              : `Tapping ${plural(ui.taps.length, 'source')} in order.`}
          </p>
          {sacrifices.length === 0 ? null : (
            <p className="dec-sub dec-left">{sacrifices.join(', ')} will be sacrificed.</p>
          )}
          {ui.taps.some((t) => t.tapped !== undefined) ? (
            <p className="dec-sub dec-left">
              {ui.taps
                .flatMap((t) => (t.tapped === undefined ? [] : [nameOf(index, t.tapped)]))
                .join(', ')}{' '}
              will be tapped too.
            </p>
          ) : null}
          <ErrorLine error={error} />
        </section>
      );
    },

    declareBlockers: (d) => {
      // D-149 (CR 509.1d): what blocking costs, the total for the chosen blockers and what the mana covers now.
      const row = blockCostRow(d, ui.block.blocks, index);
      const passing = <PassingDamagePanel view={view} decision={d} blocks={ui.block.blocks} />;
      if (row === null) return passing;
      const warning = blockCostWarning(row);
      return (
        <>
          {passing}
          <section className="dec-panel dec-block-cost" aria-label="Cost of blocking">
            <h3 className="dec-panel-title">Cost of blocking</h3>
            <p className="dec-sub dec-attack-cost-row" data-block-cost>
              {blockCostText(row)}
              {row.blockers > 0 ? (
                <span className="dec-block-total">
                  {row.blockers} chosen: <ManaCost cost={row.total} />
                </span>
              ) : null}
            </p>
            {warning === null ? null : (
              <p className="dec-sub dec-warn" role="status">
                {warning}
              </p>
            )}
          </section>
        </>
      );
    },

    declareAttackers: (d) => {
      // CR 508.1b (Master Warcraft): the targets sent are placeholders, the active player chooses them next: nothing to aim or to pay yet.
      if (targetsChosenAgain(d)) return null;
      const multi = ui.attacks.flatMap((pick) => {
        const candidate = d.candidates.find((c) => c.attacker === pick.attacker);
        return candidate !== undefined && candidate.targets.length > 1 ? [{ pick, candidate }] : [];
      });
      const taxes = taxRows(d, ui.attacks, index, view.viewer, view.seats.length);
      const costs =
        taxes.length === 0 ? null : (
          <section className="dec-panel dec-attack-costs" aria-label="Cost of attacking">
            <h3 className="dec-panel-title">Cost of attacking</h3>
            {taxes.map((row) => {
              const warning = taxRowWarning(row);
              return (
                <div
                  key={row.target.kind === 'player' ? `p${row.target.seat}` : row.target.object}
                  data-attack-cost={row.label}
                >
                  <p className="dec-sub dec-attack-cost-row">
                    {taxRowText(row)}
                    {row.attackers > 0 ? (
                      <>
                        {' '}
                        {row.attackers} chosen: <ManaCost cost={row.total} />
                      </>
                    ) : null}
                  </p>
                  {warning === null ? null : (
                    <p className="dec-sub dec-warn" role="status">
                      {warning}
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        );
      if (multi.length === 0) return costs;
      const groupTargets = multi.reduce<AttackTarget[]>((all, { candidate }) => {
        for (const t of candidate.targets)
          if (!all.some((a) => sameAttackTarget(a, t))) all.push(t);
        return all;
      }, []);
      return (
        <>
          {costs}
          <section className="dec-panel dec-attack-targets" aria-label="Attack targets">
            <h3 className="dec-panel-title">Who is attacked</h3>
            {multi.length > 1 ? (
              <div className="dec-attack-group" data-attack-group>
                <p className="dec-sub dec-left">
                  Send several at once: how many of your {ui.attacks.length} attackers hit each
                  target.
                </p>
                {groupTargets.map((t) => {
                  const able = countAttackersAble(ui.attacks, d.candidates, t);
                  const label = attackTargetLabel(t, index, view.viewer, view.seats.length);
                  return (
                    <label
                      key={t.kind === 'player' ? `p${t.seat}` : t.object}
                      className="dec-attack-row"
                    >
                      <span>{label}</span>
                      <input
                        type="number"
                        className="dec-attack-count"
                        aria-label={`Attackers sent at ${label}`}
                        min={0}
                        max={able}
                        value={countAttackersAt(ui.attacks, t)}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (!Number.isFinite(n)) return;
                          const other = groupTargets.find((g) => !sameAttackTarget(g, t)) ?? null;
                          update((u) => ({
                            ...u,
                            attacks: sendAttackers(u.attacks, d.candidates, t, n, other),
                          }));
                        }}
                      />
                      <span className="dec-attack-of">of {able}</span>
                    </label>
                  );
                })}
              </div>
            ) : null}
            <div className="dec-attack-rows">
              {multi.map(({ pick, candidate }) => {
                const selectedIndex = candidate.targets.findIndex((t) =>
                  sameAttackTarget(t, pick.target),
                );
                const name = nameOf(index, pick.attacker);
                return (
                  <label key={pick.attacker} className="dec-attack-row">
                    <span>{name}</span>
                    <select
                      value={selectedIndex}
                      onChange={(e) => {
                        const target = candidate.targets[Number(e.target.value)];
                        if (target === undefined) return;
                        update((u) => ({
                          ...u,
                          attacks: setAttackTarget(u.attacks, d.candidates, pick.attacker, target),
                        }));
                      }}
                    >
                      {candidate.targets.map((t, i) => (
                        <option key={t.kind === 'player' ? `p${t.seat}` : t.object} value={i}>
                          {attackTargetLabel(t, index, view.viewer, view.seats.length)}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
          </section>
        </>
      );
    },
  };
  return handleDecision(pending, handlers);
}
