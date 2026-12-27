// Shared by the owner-only Worker and the demo. No tool can commit a record.
type Field = { type: 'number' | 'integer' | 'string'; description: string; enum?: string[] };
const amount: Field = { type: 'number', description: 'USD, up to two decimal places.' };
const count: Field = { type: 'integer', description: 'Positive, exact unit count.' };
const price = {
  quantity: count, amount,
  basis: { type: 'string', enum: ['each', 'total'], description: 'Clarify if ambiguous.' },
} satisfies Record<string, Field>;
const selling = {
  ...price,
  feePercent: { type: 'number', description: '13 means 13 percent of revenue. Zero if unspecified.' },
  fees: { type: 'number', description: 'Additional flat fees in USD, zero if unspecified.' },
  shipping: { type: 'number', description: 'Total seller shipping cost in USD, zero if unspecified.' },
} satisfies Record<string, Field>;
const sku: Field = { type: 'string', description: 'Exact SKU returned by inventory.' };

function tool(name: string, description: string, properties: Record<string, Field>) {
  return { type: 'function', name, description, strict: true,
    parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } };
}

export const tools = [
  tool('inventory', 'Read demo stock, costs, and the pending draft. Do this before choosing a SKU.', {}),
  tool('purchase', 'Prepare or correct an unsaved purchase for today.', {
    name: { type: 'string', description: 'Item or lot name supplied by the owner.' }, ...price,
  }),
  tool('rename_purchase', 'Correct only a misheard name on the current unsaved purchase. Never substitute a new transaction.', {
    currentName: { type: 'string', description: 'Existing purchase name from inventory.' },
    newName: { type: 'string', description: 'Corrected name explicitly given by the owner.' },
  }),
  tool('sale', 'Prepare or correct an unsaved sale from demo inventory for today.', { sku, ...selling }),
  tool('what_if', 'Project a hypothetical sale without changing anything. For a pending purchase use DRAFT as sku and spread the full purchase cost over the sellable quantity. Otherwise use a stock SKU.', { sku, ...selling }),
  tool('target', 'Minimum price each for a desired total profit after fees and shipping. Use a stock SKU for the requested units or DRAFT to recover the entire unsaved purchase cost.', {
    sku: { ...sku, description: 'Stock SKU from inventory or DRAFT for the pending purchase.' },
    quantity: count, desiredProfit: amount, feePercent: selling.feePercent, fees: selling.fees, shipping: selling.shipping,
  }),
];

// Decode once so the draft can check identity before a failed field validation
// blocks review. Never apply values until they pass the full schema.
export function parseArguments(input: string): Record<string, unknown> | null {
  if (input.length > 2048) return null;
  try {
    const obj = JSON.parse(input);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch { return null; }
}

export function validArguments(name: string, obj: Record<string, unknown>): boolean {
  const spec = tools.find(t => t.name === name);
  if (!spec) return false;
  const { required, properties } = spec.parameters;
  if (Object.keys(obj).length !== required.length) return false;
  for (const k of required) {
    const field = properties[k], v = obj[k];
    if (!Object.hasOwn(obj, k)) return false;
    if (field.type === 'string') {
      if (typeof v !== 'string' || !v.trim() || v.length > 80 || /[\x00-\x1f]/.test(v) || (field.enum && !field.enum.includes(v))) return false;
    } else if (field.type === 'integer') {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 10000) return false;
    } else if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1000000 ||
        Number(v.toFixed(2)) !== v || (k === 'feePercent' && v > 100)) return false;
  }
  return true;
}
