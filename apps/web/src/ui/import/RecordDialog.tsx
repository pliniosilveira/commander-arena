/** The record of one deck (issue 1222): its games, then the same numbers for each version of its cards. */
import type { DeckRecord } from '../../records/deck-record';
import { Dialog } from './Dialog';
import { changesText, RECORD_NOTE, recordRows } from './record-words';

const dayOf = (at: number): string =>
  new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });

export function RecordDialog({
  name,
  record,
  onClose,
}: {
  name: string;
  record: DeckRecord;
  onClose: () => void;
}) {
  return (
    <Dialog title={`Record of ${name}`} onClose={onClose}>
      <dl className="imp-record">
        {recordRows(record).map(({ label, text }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <p className="scr-help">{RECORD_NOTE}</p>
      {record.versions.length > 1 && (
        <>
          <h3 className="imp-versions">Versions</h3>
          <p className="scr-help">A change of cards makes a new version. The newest is first.</p>
          {record.versions.map((version) => {
            const first = dayOf(version.firstPlayed);
            const last = dayOf(version.lastPlayed);
            return (
              <section key={version.number} className="imp-version" data-version={version.number}>
                <h4>
                  Version {version.number}{' '}
                  <span className="scr-help">
                    {first === last ? `played ${first}` : `played ${first} to ${last}`}
                  </span>
                </h4>
                <dl className="imp-record">
                  {recordRows(version).map(({ label, text }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
                  {version.added.length > 0 && (
                    <div className="imp-record-cards">
                      <dt>Cards added</dt>
                      <dd>{changesText(version.added)}</dd>
                    </div>
                  )}
                  {version.removed.length > 0 && (
                    <div className="imp-record-cards">
                      <dt>Cards removed</dt>
                      <dd>{changesText(version.removed)}</dd>
                    </div>
                  )}
                </dl>
              </section>
            );
          })}
        </>
      )}
    </Dialog>
  );
}
