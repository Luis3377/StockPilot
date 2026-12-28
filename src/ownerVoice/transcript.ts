// Live caption events have audio intervals, but no turn ID. Keep each side's
// fragments independently. Never infer an audio or tool boundary from a caption.
export type VoiceTurn = { text: string; reply: string; complete?: boolean; interrupted?: boolean };
type Piece = { delta: string; start_ms?: number; end_ms?: number; event_id?: string };
type Row = { user: Piece[]; assistant: Piece[]; turn: VoiceTurn };

function start(row: Row) {
  return row.user[0]?.start_ms ?? row.assistant[0]?.start_ms;
}
function lastEnd(parts: Piece[]) {
  return parts.at(-1)?.end_ms ?? parts.at(-1)?.start_ms;
}
export class Transcript {
  private rows: Row[] = [];
  private seen = new Set<string>();
  private silenced = false;
  get turns() { return this.rows.map(row => row.turn); }

  finish(interrupted = false) {
    const row = this.rows.at(-1);
    // Playback can start before its first caption.
    if (interrupted) this.silenced = true;
    if (!row || row.turn.interrupted || (!row.turn.reply && !interrupted)) return;
    row.turn = { ...row.turn, complete: !interrupted, interrupted };
  }

  append(side: 'user' | 'assistant', piece: Piece) {
    const { event_id, delta, start_ms: time } = piece;
    if (!delta || (event_id && this.seen.has(event_id))) return;
    if (event_id) this.seen.add(event_id);
    let index = this.rows.length - 1;
    // An earlier timestamp can repair an old bubble without changing playback.
    while (index > 0 && time !== undefined && time < (start(this.rows[index]) ?? -1)) index--;
    let row: Row | undefined = this.rows[index];
    const latest = index === this.rows.length - 1;
    const late = row && time !== undefined && time < Math.max(lastEnd(row.user) ?? -1, lastEnd(row.assistant) ?? -1);
    if (latest && row && side === 'user' && (row.turn.reply || row.turn.interrupted)) {
      const end = lastEnd(row.user);
      // A brief interjection while a sentence continues isn't a new question.
      // Without timing, prefer joining fragments until a response boundary.
      const gap = time !== undefined && end !== undefined && time - end >= 650;
      if ((!late && (row.turn.complete || row.turn.interrupted || !row.user.length)) || gap) row = undefined;
    }
    if (this.silenced && side === 'assistant') return;
    const startsTurn = !row;
    if (!row) {
      row = { user: [], assistant: [], turn: { text:'', reply:'' } };
      this.rows.push(row);
    }
    if (side === 'assistant' && row.turn.interrupted) return;
    if (side === 'user' && latest && (!late || startsTurn)) this.silenced = false;
    const parts = row[side];
    const before = time === undefined ? -1 : parts.findIndex(p => p.start_ms !== undefined && p.start_ms > time);
    parts.splice(before < 0 ? parts.length : before, 0, piece);
    const field = side === 'user' ? 'text' : 'reply';
    row.turn = { ...row.turn, [field]: parts.map(p => p.delta).join('') };
    return { startsTurn, historical: !latest || (!!late && !startsTurn && (side === 'user' || before >= 0)) };
  }
}
