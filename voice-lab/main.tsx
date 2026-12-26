import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioLines, Box, Check, Mic, PhoneOff, Play, RotateCcw, ShieldCheck } from 'lucide-react';
import { formatMoney as money } from '../src/domain/money';
import { Demo, type Preview } from '../src/ownerVoice/demo';
import { connect } from '../src/ownerVoice/live';
import './style.css';

function Figures({ p, title }: { p: Preview; title: string }) {
  return <section className="figures">
    <small>{title}</small>
    <h3>{p.quantity} × {p.name}</h3>
    <dl>
      {p.targetEach !== undefined && <><dt>Minimum each</dt><dd>{money(p.targetEach)}</dd></>}
      <dt>{p.kind === 'purchase' ? 'Purchase cost' : 'Revenue'}</dt><dd>{money(p.total)}</dd>
      {p.cost !== undefined && <>
        <dt>Item cost</dt><dd>{money(p.cost)}</dd>
        <dt>Fees / shipping</dt><dd>{money(p.fees!)} / {money(p.shipping!)}</dd>
        <dt>Profit</dt><dd>{money(p.profit!)}</dd>
      </>}
    </dl>
  </section>;
}

function Studio() {
  const [demo] = useState(() => new Demo());
  const [phase, setPhase] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [enabled, setEnabled] = useState(false);
  const [review, setReview] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [captions, setCaptions] = useState<{ speaker: string; text: string }[]>([]);
  const audio = useRef<HTMLAudioElement>(null);
  const pass = useRef<HTMLInputElement>(null);
  const stop = useRef<() => void>(undefined);
  const [, refresh] = useState(0);
  const busy = phase !== 'idle';
  useEffect(() => {
    fetch('/voice/status', { cache: 'no-store', redirect: 'error' }).then(r => r.ok && r.json())
      .then(s => setEnabled(s?.enabled === true)).catch(() => setEnabled(false));
    return () => stop.current?.();
  }, []);

  function begin() {
    const code = pass.current?.value.trim();
    if (busy || !enabled || !code || !audio.current) return;
    pass.current!.value = '';
    setPhase('connecting');
    setNote(''); setError(''); setCaptions([]);
    stop.current = connect(code, demo, audio.current, {
      started: () => setPhase('live'),
      ended: message => { setNote(message); setPhase('idle'); stop.current = undefined; },
      changed: problem => { setError(problem ?? ''); refresh(n => n + 1); },
      caption: (speaker, delta) => setCaptions(lines => {
        const last = lines.at(-1);
        const merge = last?.speaker === speaker;
        return [...(merge ? lines.slice(0, -1) : lines), { speaker, text: ((merge ? last.text : '') + delta).slice(-500) }].slice(-4);
      }),
    });
  }

  function example() {
    demo.run('purchase', JSON.stringify({ name: 'Electronics', quantity: 30, amount: 500, basis: 'total' }));
    const result = demo.run('target', JSON.stringify({ sku: 'DRAFT', quantity: 25, desiredProfit: 500, feePercent: 13, fees: 0, shipping: 0 }));
    setCaptions([{ speaker: 'You', text: 'I paid $500 for 30 electronics. Five are broken. What price gets me $500 profit after a 13% fee?' },
      { speaker: 'StockPilot', text: 'Sell the 25 working items for at least ' + money(result.hypothetical!.targetEach!) + ' each, before shipping. Your draft still has all 30.' }]);
    setNote('Local example · No audio or AI used.');
  }

  return <>
    <header><div className="brand"><Box aria-hidden/>StockPilot</div><small>Owner preview</small></header>
    <main>
      <div className="stage">
        <small className="status"><i/>{busy ? 'Microphone session' : enabled ? 'Voice available' : 'Live voice off'}</small>
        <div className={'signal ' + (phase === 'live' ? 'active' : '')} aria-hidden>
          {Array.from({ length: 21 }, (_, i) => <b key={i}/>)}
        </div>
        <h1>{phase === 'live' ? 'Go ahead, I’m listening.' : busy ? 'Connecting…' : 'Talk it through.'}</h1>
        <p>{busy ? 'You can interrupt at any time. Leaving this page ends the call.' : 'Talk through a deal, check your stock or work out a selling price.'}</p>
        <audio ref={audio} autoPlay/>
        {busy ? <button className="end" onClick={() => stop.current?.()}><PhoneOff/>End call</button> :
          enabled && !review && !demo.draft && <form onSubmit={e => { e.preventDefault(); begin(); }}>
            <label htmlFor="pass">One-time trial pass</label>
            <input id="pass" type="password" ref={pass} required autoComplete="off" pattern="[a-f0-9]{64}"/>
            <p>Start sends microphone audio and demo details to OpenAI for a paid three-minute test with an AI voice. Use made-up data only.</p>
            <button><Mic/>Start paid test</button>
          </form>}
        {!busy && !demo.draft && !review && <button className={enabled ? 'quiet' : ''} onClick={example}><Play/>Try a local example</button>}
        <div role="status">{note}</div>
        {error && <p role="alert">{error}</p>}
        {!!captions.length && <div className="captions">
          {captions.map((c, i) => <p key={i}><strong>{c.speaker}</strong> {c.text}</p>)}
        </div>}
        {!captions.length && <div className="cue"><AudioLines/>“What if I sell all six lamps for $25 each?”</div>}
      </div>
      <aside>
        <section><small>Demo inventory</small>
          {demo.items.map(item => <div key={item.sku} className="stock">
            <div>{item.name}<span>{money(item.unitCost)} each</span></div><strong>× {item.quantity}</strong>
          </div>)}
        </section>
        {demo.draft && <Figures p={demo.draft} title={(review ? 'Review ' : 'Unsaved ') + demo.draft.kind}/>}
        {demo.blocked && <p>Correction needed before review. You can discard and start over.</p>}
        {!busy && (demo.draft || demo.blocked) && <div className="actions">
          {review ? <>
            <button onClick={() => {
              if (demo.confirm()) { setNote('Applied to this demo only.'); setReview(false); setCaptions([]); }
            }}><Check/>Confirm demo {demo.draft?.kind}</button>
            <button className="quiet" onClick={() => setReview(false)}>Back</button>
          </> : <>
            {demo.draft && <button disabled={demo.blocked} onClick={() => setReview(true)}>Review draft</button>}
            <button className="quiet" onClick={() => { demo.discard(); setCaptions([]); setError(''); setNote('Draft discarded.'); }}><RotateCcw/>Discard</button>
          </>}
        </div>}
        {!review && demo.comparison && <Figures p={demo.comparison} title="What if · estimate only"/>}
        <footer><ShieldCheck/>Demo only. Changes disappear on reload. Your real inventory stays separate.</footer>
      </aside>
    </main>
  </>;
}
createRoot(document.getElementById('root')!).render(<Studio/>);
