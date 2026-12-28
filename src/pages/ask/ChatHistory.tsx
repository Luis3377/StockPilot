import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { History, Pencil, Trash2 } from 'lucide-react';
import { clearThreads, deleteThread, HISTORY_KEY, renameThread, threads, type Thread } from '../../ai/assistant/history';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useAskChat } from './AskOutlet';
import { Reply } from './Reply';

type Action = { kind: 'rename' | 'delete' | 'view'; id: string } | { kind: 'clear' };

export function ChatHistory({ disabled, resume, canResume }: {
  disabled: boolean; resume: (thread: Thread) => void; canResume: (thread: Thread) => boolean;
}) {
  const { assistant, update, turns } = useAskChat();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Thread[]>([]);
  const [action, setAction] = useState<Action>();
  const [title, setTitle] = useState('');
  const [error, setError] = useState(false);
  const thread = action && 'id' in action ? list.find(t => t.id === action.id) : undefined;
  const body = useRef<HTMLDivElement>(null);
  // The previous button disappears when the view changes. Keep keyboard
  // focus inside the dialog so Tab and Escape still work after a rename.
  useLayoutEffect(() => {
    const panel = body.current?.closest<HTMLElement>('[role="dialog"]');
    if (open && panel && !panel.contains(document.activeElement)) panel.focus();
  }, [open, action]);
  function refresh() {
    try { setList(threads()); setError(false); }
    catch { setList([]); setError(true); }
  }
  useEffect(() => {
    if (!open) return;
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key === HISTORY_KEY) { refresh(); setAction(undefined); }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [open]);
  function apply() {
    if (!action || action.kind === 'view') return;
    try {
      if (action.kind === 'rename') renameThread(action.id, title);
      else {
        if (action.kind === 'clear') clearThreads();
        else deleteThread(action.id);
        if (assistant?.thread && (action.kind === 'clear' || action.id === assistant.thread)) {
          // Leave unsaved cards, local conversations and the message being typed alone.
          update({ assistant: { ...assistant, thread: undefined, history: [], carry: undefined, recent: [] },
            turns: turns.filter(t => !t.ai || t.voice) });
        }
      }
      setAction(undefined);
      refresh();
    } catch { setError(true); }
  }
  const back = () => setAction(undefined);
  return <>
    <button type="button" className="ask-icon" aria-label="Chat history" disabled={disabled}
      onClick={() => { refresh(); back(); setOpen(true); }}><History size={19} /></button>
    <Dialog open={open} onClose={() => setOpen(false)} title="Chat history" confirmDiscard={false}>
      <div ref={body} className="space-y-4 text-sm">
        {error && <p role="alert">Couldn’t access saved chats. Check storage for this browser.</p>}
        {action?.kind === 'view' && thread ? <>
          <Button size="sm" onClick={back}>All chats</Button>
          <h3 className="break-words text-base font-semibold">{thread.title}</h3>
          <p className="text-ink-2">Saved text only. These earlier answers may be out of date.</p>
          {canResume(thread) ? <Button variant="primary" onClick={() => {
            setOpen(false);
            resume(thread);
          }}>Continue chat</Button> : <p>Read-only. To continue, use the same demo, account, mode and currency with AI on. Finish current drafts first.</p>}
          {thread.turns.map((turn, i) => <div key={i} className="space-y-2 break-words">
            <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-xl bg-accent-soft px-3 py-2">{turn.text}</p>
            <Reply turn={{ ...turn, id: i }} last={false} />
          </div>)}
        </> : action?.kind === 'rename' ? <form className="space-y-3" onSubmit={e => { e.preventDefault(); apply(); }}>
          <label className="block">Chat name
            <input className="mt-1 w-full rounded-lg border border-line bg-surface p-3 text-base" autoFocus
              value={title} maxLength={72} onChange={e => setTitle(e.target.value)} />
          </label>
          <Button type="submit" variant="primary" disabled={!title.trim()}>Save name</Button> <Button onClick={back}>Cancel</Button>
        </form> : action?.kind === 'clear' || action?.kind === 'delete' ? <>
          <p className="break-words">{thread ? 'Delete “' + thread.title + '”?' : 'Clear all saved AI text chats in this browser?'} This cannot be undone. Unsaved cards and inventory stay unchanged.</p>
          <Button variant="danger" onClick={apply}>{thread ? 'Delete chat' : 'Clear all chats'}</Button> <Button onClick={back}>Cancel</Button>
        </> : <>
          <p className="text-ink-2">Only in this browser. Up to 30 demo AI chats with the last 30 text exchanges each. Voice, drafts and local answers aren’t saved here.</p>
          {list.length === 0 && !error && <p>No saved chats yet.</p>}
          {list.map(t => <div key={t.id} className="flex items-center gap-1 rounded-xl border border-line p-2">
            <button type="button" className="min-w-0 flex-1 break-words p-1 text-left font-medium" onClick={() => setAction({ kind: 'view', id: t.id })}>
              {t.title}<span className="block text-xs font-normal text-ink-2">{new Date(t.updated).toLocaleDateString()}</span>
            </button>
            <button type="button" className="ask-icon" aria-label={'Rename ' + t.title} onClick={() => {
              setTitle(t.title); setAction({ kind: 'rename', id: t.id });
            }}><Pencil size={16} /></button>
            <button type="button" className="ask-icon" aria-label={'Delete ' + t.title} onClick={() => setAction({ kind: 'delete', id: t.id })}>
              <Trash2 size={16} />
            </button>
          </div>)}
          {(list.length > 0 || error) && <Button onClick={() => setAction({ kind: 'clear' })}>Clear all</Button>}
        </>}
      </div>
    </Dialog>
  </>;
}
