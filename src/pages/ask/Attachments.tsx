import { useLayoutEffect, useRef, useState } from 'react';
import { Camera, FileUp, Images } from 'lucide-react';
import { IMAGE_RETENTION } from '../../ai/assistant/consent';
import { AttachmentsUnavailable, type Gateway, type Status } from '../../ai/assistant/gateway';
import type { Allowance } from '../../ai/assistant/stream';
import { prepare, type Prepared } from '../../ai/attachments/media';
import type { Draft, Purpose } from '../../ai/attachments/review';
import { store } from '../../data/store';
import { todayISO } from '../../domain/dates';
import { calcContext } from '../../insights/calculations';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ImportDialog } from '../dialogs/ImportDialog';
import { DocumentReview } from './DocumentReview';

type Props = { status: Status; gateway: Gateway; close: () => void; unavailable: () => void; spent: (allowance: Allowance) => void };
const pictures = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
const message = (e: unknown) => e instanceof Error && /^(This |Choose |Attachment |Select |JPEG |Could not |Images |Incomplete |Unreadable |Allowance |Document too )/.test(e.message) ?
  e.message : 'Could not read the sample. Check the file and try again.';

export function Attachments({ status, gateway, close, unavailable, spent }: Props) {
  const [ready, setReady] = useState(false);
  const [preview, setPreview] = useState<Prepared>();
  const [purpose, setPurpose] = useState<Purpose>('purchase_document');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [confirmed, confirm] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [csv, setCSV] = useState<{ name: string; text: string }>();
  const [queue, setQueue] = useState<File[]>([]);
  const operation = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null), photos = useRef<HTMLInputElement>(null), file = useRef<HTMLInputElement>(null);
  // Recheck on each opening before mounting any file inputs.
  useLayoutEffect(() => {
    const op = new AbortController();
    gateway.confirmAttachments(status, store.getState().dataset, op.signal).then(() => {
      if (!op.signal.aborted) setReady(true);
    }).catch(() => {
      if (!op.signal.aborted) unavailable();
    });
    return () => {
      op.abort();
      operation.current?.abort();
    };
  }, []);

  function stop() {
    operation.current?.abort();
    operation.current = null;
    setProgress('');
    confirm(false);
  }
  async function choose(files: File[], asFiles = false) {
    if (!files.length || operation.current) return;
    setError('');
    confirm(false);
    setPreview(undefined);
    setDraft(undefined);
    const op = operation.current = new AbortController();
    try {
      const first = files[0];
      if (asFiles) {
        if (files.length > 10) throw Error('Choose up to ten separate documents.');
        setQueue(files.slice(1));
        files = [first];
      }
      if (/\.csv$/i.test(first.name) || first.type === 'text/csv') {
        if (first.size > 10 * 1024 * 1024) throw Error('This CSV is over 10 MB. Split it first.');
        setProgress('Opening local import…');
        const text = await first.text();
        if (!op.signal.aborted) setCSV({ name: first.name, text });
        return;
      }
      if (/\.xlsx?$/i.test(first.name)) throw Error('This workbook format is pending review. Export as CSV first.');
      const result = await prepare(files, status.limits.attachments!, op.signal, msg => {
        if (!op.signal.aborted) setProgress(msg);
      });
      if (op.signal.aborted) return;
      setPurpose('purchase_document');
      setPreview(result);
    } catch (e) { if (!op.signal.aborted) setError(message(e)); }
    finally { if (operation.current === op) stop(); }
  }
  function next() {
    stop();
    setCSV(undefined);
    setPreview(undefined);
    setDraft(undefined);
    if (queue.length) void choose(queue, true);
    else close();
  }
  async function send() {
    if (!preview || !confirmed || operation.current || !preview.pages.length) return;
    const op = operation.current = new AbortController();
    const timeout = window.setTimeout(() => op.abort('timeout'), 95000);
    const { data, settings, dataset } = store.getState();
    setProgress('Reading sample…');
    setError('');
    try {
      const result = await gateway.extract(preview, purpose, calcContext(data, settings, todayISO()), dataset, status, op.signal);
      op.signal.throwIfAborted();
      spent(result.allowance);
      setDraft(result.draft);
    } catch (e) {
      if (op.signal.reason === 'timeout') setError('Reading timed out. No retry was made.');
      else if (!op.signal.aborted && e instanceof AttachmentsUnavailable) unavailable();
      else if (!op.signal.aborted) setError(message(e));
    } finally {
      clearTimeout(timeout);
      if (operation.current === op) stop();
    }
  }
  function pick(e: React.ChangeEvent<HTMLInputElement>, separate = false) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    void choose(files, separate);
  }
  if (!ready) return <Dialog open title="Add to Ask" onClose={close} size="sm" confirmDiscard={false}>
    <p role="status">Checking upload availability…</p>
  </Dialog>;
  if (csv) return <ImportDialog open initial={csv} onClose={next} />;
  if (draft && preview) return <DocumentReview original={draft} preview={preview} done={next} />;
  return <Dialog open title={preview ? 'Check the preview' : 'Add to Ask'} onClose={close} size="md" confirmDiscard={false}>
    <div className="space-y-4 text-sm">
      {queue.length > 0 && <p>{queue.length} more files waiting. Each needs a separate review.</p>}
      {error && <p role="alert" className="text-bad-text">{error}</p>}
      {progress ? <><p role="status">{progress}</p><Button onClick={stop}>Cancel</Button></> :
        !preview ? <>
          <p>Use made-up samples only. Photos selected together are one document or one item. Add file queues separate documents. CSV stays on this device.</p>
          <Button className="w-full" icon={<Camera />} onClick={() => camera.current?.click()}>Take photo</Button>
          <Button className="w-full" icon={<Images />} onClick={() => photos.current?.click()}>Choose photo</Button>
          <Button className="w-full" icon={<FileUp />} onClick={() => file.current?.click()}>Add file</Button>
          <input hidden data-testid="camera" type="file" ref={camera} accept="image/*" capture="environment" onChange={pick} />
          <input hidden data-testid="photos" type="file" ref={photos} accept={pictures} multiple onChange={pick} />
          <input hidden data-testid="files" type="file" ref={file} multiple accept={pictures + ',.pdf,.csv'} onChange={e => pick(e,true)} />
          {!!queue.length && <Button onClick={next}>Skip this file</Button>}
        </> : <>
          {!preview.pdf && <label>Read as
            <select className="ml-2 rounded-lg border border-line bg-surface p-2" value={purpose}
              onChange={e => { setPurpose(e.target.value as Purpose); confirm(false); }}>
              <option value="purchase_document">Receipt or invoice</option>
              <option value="item_photo">One item</option>
            </select>
          </label>}
          <div className="flex snap-x gap-3 overflow-x-auto">{preview.pages.map((p,i) =>
            <figure key={i} className="w-4/5 shrink-0 snap-start rounded-lg bg-surface-2 p-2">
              <img alt={'Preview page ' + (i+1)} className="mx-auto max-h-64 object-contain" src={'data:image/jpeg;base64,' + p.data}/>
              <figcaption>Page {i+1} of {preview.pages.length}</figcaption>
            </figure>)}</div>
          <p>Location metadata removed. Check for personal details still visible in the picture. StockPilot sends these preview images and demo settings to OpenAI. OpenAI may keep them for up to 30 days to check for misuse.</p>
          <p>{IMAGE_RETENTION}</p>
          <label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e => confirm(e.target.checked)} />
            These are made-up samples. Send these previews to OpenAI for this review.</label>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={!confirmed} onClick={send}>Read sample</Button>
            <Button onClick={next}>Discard</Button>
          </div>
        </>}
    </div>
  </Dialog>;
}
