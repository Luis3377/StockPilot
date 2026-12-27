import { useState, type ReactNode } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { Turn } from './AskOutlet';

// Only render known elements. Treat everything else (including HTML,
// images and unsupported URL schemes) as text. No remote preview requests.
function inline(text: string) {
  const nodes: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(/\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gi)) {
    nodes.push(text.slice(at, m.index));
    if (m[1]) nodes.push(<strong key={m.index}>{m[1]}</strong>);
    else {
      let href: URL | undefined;
      try { href = new URL(m[3]); } catch { /* display malformed links literally */ }
      nodes.push(href && !href.username && !href.password ?
        <a key={m.index} href={href.href} title={href.host} className="text-accent-text underline"
          target="_blank" rel="noopener noreferrer nofollow">{m[2]}</a> : m[0]);
    }
    at = m.index + m[0].length;
  }
  nodes.push(text.slice(at));
  return nodes;
}
const cells = (s: string) => s.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
const bullet = /^([-*+]|\d+\.)\s+(.+)/;

export function Formatted({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const content = [];
  for (let i = 0; i < lines.length;) {
    const key = i, line = lines[i++].trim();
    if (!line) continue;
    const row = cells(line), divider = cells(lines[i] ?? '');
    if (row.length > 1 && divider.length === row.length && divider.every(s => /^:?-{3,}:?$/.test(s))) {
      i++;
      const rows = [];
      while (i < lines.length && cells(lines[i]).length === row.length) {
        rows.push(<tr key={i}>{cells(lines[i++]).map((v, k) => <td key={k} className="border-t border-line p-2">{inline(v)}</td>)}</tr>);
      }
      content.push(<div key={key} tabIndex={0} className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left text-sm"><thead className="bg-surface-2">
          <tr>{row.map((v, k) => <th scope="col" className="p-2" key={k}>{inline(v)}</th>)}</tr>
        </thead><tbody>{rows}</tbody></table>
      </div>);
    } else if (bullet.test(line)) {
      const ordered = /^\d/.test(line);
      const List = ordered ? 'ol' : 'ul';
      const items = [];
      i--;
      while (i < lines.length) {
        const m = lines[i].trim().match(bullet);
        if (!m || /^\d/.test(m[1]) !== ordered) break;
        items.push(<li key={i++}>{inline(m[2])}</li>);
      }
      content.push(<List key={key} className={ordered ? 'list-decimal pl-5' : 'list-disc pl-5'}>{items}</List>);
    } else if (/^#{1,6} /.test(line)) {
      content.push(<p key={key} className="font-semibold">{inline(line.replace(/^#+ /, ''))}</p>);
    } else content.push(<p key={key}>{inline(line)}</p>);
  }
  return <div className="min-w-0 space-y-1.5 text-[15px]" data-reply>{content}</div>;
}

export function Reply({ turn, last, prepare }: { turn: Turn; last: boolean; prepare?: (text: string) => void }) {
  const [copy, setCopy] = useState('');
  async function copyReply() {
    try { await navigator.clipboard.writeText(turn.reply); setCopy('Copied'); }
    catch { setCopy('Select the text to copy.'); }
  }
  return <>
    <Formatted text={turn.reply} />
    <div className="mt-1 flex items-center gap-4 text-xs text-ink-2">
      <button type="button" className="flex min-h-9 items-center gap-1" aria-label="Copy reply" onClick={copyReply}>
        {copy === 'Copied' ? <Check size={15} /> : <Copy size={15} />} {copy || 'Copy'}
      </button>
      {last && prepare && !turn.voice && <button type="button" className="flex min-h-9 items-center gap-1"
        title="Review the question before sending again" onClick={() => prepare(turn.text)}><RotateCcw size={15} /> Retry</button>}
    </div>
  </>;
}
