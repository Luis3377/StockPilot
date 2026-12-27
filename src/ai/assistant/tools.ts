// The AI assistant's tools: names, descriptions and argument schemas only (contract §6).
//
// Shared by the server, which sends them to the model and checks every call against them,
// and the browser, which implements them on the person's own records with StockPilot's own
// calculations. No implementation lives here, and nothing here can save a record: the
// propose_* tools only make drafts that the person reviews in the existing forms.
//
// Pure TypeScript with no imports, so the Worker can include this file directly.

type Base = { description: string; nullable?: boolean };
export type Spec =
  | (Base & { kind: 'string'; max: number; enum?: readonly string[]; date?: boolean })
  | (Base & { kind: 'number'; min: number; max: number })
  | (Base & { kind: 'integer'; min: number; max: number })
  | (Base & { kind: 'object'; properties: Record<string, Spec> })
  | (Base & { kind: 'array'; items: Spec; maxItems: number });

export interface ToolDef {
  name: string;
  description: string;
  /** read: answers from records; draft: prepares something for the person to review. */
  effect: 'read' | 'draft';
  parameters: Extract<Spec, { kind: 'object' }>;
}

/** The app's period keys (src/domain/dates.ts PeriodKey); a test keeps the two lists equal. */
export const PERIOD_PRESETS = ['this_month', 'last_month', 'last_30', 'last_90', 'this_year', 'last_year', 'all'] as const;
export const METRICS = ['profit', 'revenue', 'expenses', 'inventory_cost', 'inventory_worth', 'projected_profit'] as const;
export const CHANGE_FIELDS = [
  'name', 'quantity', 'total_cost', 'unit_cost', 'condition', 'category', 'purchase_date', 'source',
  'total_price', 'unit_price', 'fees', 'shipping', 'sale_date', 'platform',
] as const;

/** Largest JSON arguments the server accepts for one call. */
export const MAX_ARGUMENT_CHARS = 16_384;
/** Largest JSON output the browser may return for one call (contract §5.1). */
export const MAX_OUTPUT_CHARS = 16_384;

const str = (description: string, max = 120, more: Partial<Extract<Spec, { kind: 'string' }>> = {}): Spec => ({ kind: 'string', description, max, ...more });
const opt = (spec: Spec): Spec => ({ ...spec, nullable: true });
const int = (description: string, min: number, max: number): Spec => ({ kind: 'integer', description, min, max });
const money = (description: string): Spec => ({ kind: 'number', description: description + ' In the record currency, as a number.', min: 0, max: 100_000_000 });
const date = (description: string): Spec => str(description + ' YYYY-MM-DD.', 10, { date: true });
const obj = (properties: Record<string, Spec>, description = ''): Extract<Spec, { kind: 'object' }> => ({ kind: 'object', description, properties });

const period = obj({
  preset: opt(str('A named period. Use this or from/to, not both.', 20, { enum: PERIOD_PRESETS })),
  from: opt(date('First day, with to.')),
  to: opt(date('Last day, with from.')),
}, 'Which dates the figure covers.');
const limit = (max: number) => opt(int('Most results to return.', 1, max));

export const TOOLS: readonly ToolDef[] = [
  {
    name: 'find_items', effect: 'read',
    description: 'Search the inventory by name, SKU or category. Use it to get item IDs before anything else about an item.',
    parameters: obj({ query: str('Words to search for.', 80), limit: limit(20) }),
  },
  {
    name: 'get_item', effect: 'read',
    description: 'One inventory item: quantity on hand, cost, stock status and days since it last sold.',
    parameters: obj({ item_id: str('An item ID from find_items.', 64) }),
  },
  {
    name: 'get_figures', effect: 'read',
    description: 'A figure computed by StockPilot for a period. Every number you give must come from a tool like this one.',
    parameters: obj({ metric: str('Which figure.', 20, { enum: METRICS }), period }),
  },
  {
    name: 'compare_periods', effect: 'read',
    description: 'The same figure for two periods and the change between them, computed by StockPilot.',
    parameters: obj({ metric: str('Which figure.', 20, { enum: METRICS }), a: period, b: period }),
  },
  {
    name: 'rank_items', effect: 'read',
    description: 'Items ranked by profit, revenue, units sold or margin over a period.',
    parameters: obj({ by: str('What to rank by.', 10, { enum: ['profit', 'revenue', 'units', 'margin'] }), period, limit: limit(20) }),
  },
  {
    name: 'slow_movers', effect: 'read',
    description: 'Items in stock that have sat the longest without selling.',
    parameters: obj({ min_days: opt(int('Only items unsold for at least this many days.', 1, 3650)), limit: limit(20) }),
  },
  {
    name: 'restock_candidates', effect: 'read',
    description: 'Items that are low or out of stock, with how fast they have been selling.',
    parameters: obj({ limit: limit(20) }),
  },
  {
    name: 'propose_purchase', effect: 'draft',
    description: 'Prepare a purchase for the person to review. Saves nothing. One receipt can list many items. Give total_cost or unit_cost for each item, never both; ask if unclear.',
    parameters: obj({
      items: {
        kind: 'array', description: 'The items bought.', maxItems: 50,
        items: obj({
          name: str('Item name as the person said or the receipt shows it.'),
          quantity: int('Units bought.', 1, 100_000),
          total_cost: opt(money('What all units cost together.')),
          unit_cost: opt(money('What one unit cost.')),
          condition: opt(str('Condition, if given.', 40)),
          category: opt(str('Category, if given.', 60)),
          purchase_date: opt(date('Date bought, if not today.')),
          source: opt(str('Where it was bought, if given.', 80)),
        }),
      },
    }),
  },
  {
    name: 'propose_sale', effect: 'draft',
    description: 'Prepare a sale of an inventory item for the person to review. Saves nothing. Give total_price or unit_price, never both; ask if unclear.',
    parameters: obj({
      item_id: str('An item ID from find_items.', 64),
      quantity: int('Units sold.', 1, 100_000),
      total_price: opt(money('What the buyer paid for all units.')),
      unit_price: opt(money('What the buyer paid for one unit.')),
      fees: opt(money('Marketplace fees, if given. Never guess a fee.')),
      shipping: opt(money('Shipping the seller paid, if given.')),
      sale_date: opt(date('Date sold, if not today.')),
      platform: opt(str('Where it sold, if given.', 60)),
    }),
  },
  {
    name: 'propose_change', effect: 'draft',
    description: 'Correct a draft, or prepare a correction to a saved item or sale. A saved record only opens its usual edit form filled in; the person confirms there.',
    parameters: obj({
      target_kind: str('What to change.', 10, { enum: ['draft', 'item', 'sale'] }),
      target_id: str('The draft, item or sale ID.', 64),
      changes: {
        kind: 'array', description: 'The fields to change and their new values as the person said them.', maxItems: 10,
        items: obj({ field: str('Which field.', 20, { enum: CHANGE_FIELDS }), value: str('The new value, as text.', 120) }),
      },
    }),
  },
];

export const toolByName = (name: string) => TOOLS.find((t) => t.name === name);

/** JSON schema for one spec, in the strict form the model's function calling expects. */
export function jsonSchema(spec: Spec): Record<string, unknown> {
  const withNull = (type: string) => (spec.nullable ? [type, 'null'] : type);
  const description = spec.description ? { description: spec.description } : {};
  switch (spec.kind) {
    case 'string':
      return { type: withNull('string'), ...description, ...(spec.enum ? { enum: spec.nullable ? [...spec.enum, null] : [...spec.enum] } : {}) };
    case 'number':
    case 'integer':
      return { type: withNull(spec.kind), ...description };
    case 'array':
      return { type: withNull('array'), ...description, items: jsonSchema(spec.items) };
    case 'object':
      return {
        type: withNull('object'), ...description,
        properties: Object.fromEntries(Object.entries(spec.properties).map(([k, v]) => [k, jsonSchema(v)])),
        required: Object.keys(spec.properties),
        additionalProperties: false,
      };
  }
}

/** The tool list as sent to the model. */
export function modelTools() {
  return TOOLS.map((t) => ({ type: 'function' as const, name: t.name, description: t.description, parameters: jsonSchema(t.parameters), strict: true }));
}

function realDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// Text from a model or a record is data, never markup or control characters.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/;

function check(spec: Spec, value: unknown, path: string): string | null {
  if (value === null) return spec.nullable ? null : path + ' is missing';
  switch (spec.kind) {
    case 'string':
      if (typeof value !== 'string') return path + ' must be text';
      if (!value.trim()) return path + ' is empty';
      if (value.length > spec.max) return path + ' is too long';
      if (CONTROL.test(value)) return path + ' has control characters';
      if (spec.enum && !spec.enum.includes(value)) return path + ' is not one of the allowed values';
      if (spec.date && !realDate(value)) return path + ' is not a real date';
      return null;
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value)) return path + ' must be a number';
      if (spec.kind === 'integer' && !Number.isInteger(value)) return path + ' must be a whole number';
      if (value < spec.min || value > spec.max) return path + ' is out of range';
      // Money and counts never need more than cents.
      if (spec.kind === 'number' && Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) return path + ' has more than two decimals';
      return null;
    case 'array':
      if (!Array.isArray(value)) return path + ' must be a list';
      if (value.length === 0) return path + ' is empty';
      if (value.length > spec.maxItems) return path + ' has too many entries';
      for (let i = 0; i < value.length; i++) {
        const problem = check(spec.items, value[i], path + '[' + i + ']');
        if (problem) return problem;
      }
      return null;
    case 'object': {
      if (typeof value !== 'object' || Array.isArray(value)) return path + ' must be an object';
      const keys = Object.keys(value as object);
      const expected = Object.keys(spec.properties);
      if (keys.length !== expected.length || keys.some((k) => !Object.hasOwn(spec.properties, k))) return path + ' has missing or extra fields';
      for (const k of expected) {
        const problem = check(spec.properties[k], (value as Record<string, unknown>)[k], path ? path + '.' + k : k);
        if (problem) return problem;
      }
      return null;
    }
  }
}

/** Rules a JSON schema can't say: one of each/total, a period given one way. */
function crossCheck(name: string, args: Record<string, unknown>): string | null {
  const one = (a: unknown, b: unknown, what: string) => ((a === null) === (b === null) ? 'give either ' + what + ', not both or neither' : null);
  const periodOk = (p: unknown, path: string) => {
    const { preset, from, to } = p as { preset: string | null; from: string | null; to: string | null };
    if (preset !== null) return from === null && to === null ? null : path + ': give a preset or from/to, not both';
    if (from === null || to === null) return path + ': give a preset or both from and to';
    return from <= to ? null : path + ': from is after to';
  };
  switch (name) {
    case 'get_figures':
    case 'rank_items':
      return periodOk(args.period, 'period');
    case 'compare_periods':
      return periodOk(args.a, 'a') ?? periodOk(args.b, 'b');
    case 'propose_purchase':
      for (const [i, item] of (args.items as Record<string, unknown>[]).entries()) {
        const problem = one(item.total_cost, item.unit_cost, 'total_cost or unit_cost');
        if (problem) return 'items[' + i + ']: ' + problem;
      }
      return null;
    case 'propose_sale':
      return one(args.total_price, args.unit_price, 'total_price or unit_price');
    case 'propose_change': {
      const fields = (args.changes as { field: string }[]).map((c) => c.field);
      return new Set(fields).size === fields.length ? null : 'a field is changed twice';
    }
    default:
      return null;
  }
}

export type ToolCallCheck = { ok: true; name: string; args: Record<string, unknown> } | { ok: false; problem: string };

/** Checks one call from the model: a known tool, valid JSON, and arguments that fit its schema exactly. */
export function checkToolCall(name: unknown, argumentsJson: unknown): ToolCallCheck {
  if (typeof name !== 'string') return { ok: false, problem: 'unknown tool' };
  const tool = toolByName(name);
  if (!tool) return { ok: false, problem: 'unknown tool' };
  if (typeof argumentsJson !== 'string' || argumentsJson.length > MAX_ARGUMENT_CHARS) return { ok: false, problem: 'arguments too long' };
  let args: unknown;
  try {
    args = JSON.parse(argumentsJson);
  } catch {
    return { ok: false, problem: 'arguments are not valid JSON' };
  }
  const problem = check(tool.parameters, args, '') ?? crossCheck(name, args as Record<string, unknown>);
  return problem ? { ok: false, problem } : { ok: true, name, args: args as Record<string, unknown> };
}
