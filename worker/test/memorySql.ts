import { DatabaseSync } from 'node:sqlite';
import type { SqlLike } from '../src/ledgerCore';

/** node:sqlite stand-in for a Durable Object's SqlStorage (same SQL, same semantics). */
export function memorySql(): SqlLike {
  const db = new DatabaseSync(':memory:');
  return {
    exec(query, ...bindings) {
      const stmt = db.prepare(query);
      if (/^\s*(SELECT|WITH)\b|\bRETURNING\b/i.test(query)) {
        const rows = stmt.all(...bindings).map((r) => ({ ...(r as Record<string, unknown>) }));
        return { toArray: () => rows };
      }
      stmt.run(...bindings);
      return { toArray: () => [] };
    },
  };
}
