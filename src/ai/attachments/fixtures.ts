// Shared by offline tests only. All values are invented.
export const field = (value: string | null, confidence = 'high', asPrinted = value) =>
  ({ value, asPrinted, confidence, missing: value === null ? 'not_on_document' : null });
export const bowl = { page: 1, name: field('Blue bowl'), quantity: field('2'), unitPrice: field('3.00'),
  lineTotal: field('6.00'), brand: field(null), identifier: field(null), condition: field(null) };
export function sample() {
  return { kind: 'invoice', readable: true, unreadablePages: [] as number[], seller: field('Made-up Shop'),
    documentNumber: field('123'), date: field('2024-02-01'), currency: field('USD'), subtotal: field('8.00'),
    tax: field('1.00'), shipping: field(null), discount: field(null), total: field('9.00'),
    items: [{ ...bowl }, { ...bowl, page: 2, name: field('Red plate'), quantity: field('1'), unitPrice: field('2.00'), lineTotal: field('2.00') }] };
}
