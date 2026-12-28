import { formatQuote, type Quote } from '../../ai/assistant/quote';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';

export type Review = { quote: Quote; message?: string };

export function QuoteReview({ review, decide, cancel }: {
  review: Review; decide: (include: boolean) => void; cancel: () => void;
}) {
  const { quote, message } = review;
  const pairs = quote.pairs.length, drafts = quote.drafts.length;
  return <Dialog open size="sm" title="Include earlier context?" onClose={cancel} confirmDiscard={false}
    footer={<>
      <Button onClick={cancel}>Cancel</Button>
      <Button onClick={() => decide(false)}>Don't include</Button>
      <Button variant="primary" onClick={() => decide(true)}>Include</Button>
    </>}>
    <div className="space-y-3 text-sm">
      <p>Share {pairs} {pairs === 1 ? 'exchange' : 'exchanges'} and {drafts} unsaved {drafts === 1 ? 'draft' : 'drafts'} with OpenAI
        {message ? ' with your next question and later messages in this chat' : ' when you start the call'}?</p>
      <p className="text-ink-2">This is a short excerpt. Earlier figures can be out of date.</p>
      {quote.pairs.map((pair,i) => <div className="space-y-1 whitespace-pre-wrap break-words rounded-xl bg-surface-2 p-3" key={i}>
        <p><strong>You</strong> · {pair.user}</p>
        <p><strong>StockPilot</strong> · {pair.assistant}</p>
      </div>)}
      {quote.drafts.map(d => <p className="break-words" key={d.id}>{d.label}</p>)}
      <details><summary>Exact text and draft IDs</summary>
        <pre className="mt-2 whitespace-pre-wrap break-all text-xs">{formatQuote(quote)}</pre>
      </details>
    </div>
  </Dialog>;
}
