/**
 * The sheet schema, fixed in one place.
 *
 * `header` is written to row 1 of the spreadsheet and is what every appended
 * row lines up against. `instruction` is handed to the model so it knows what
 * that column actually wants — this is where extraction accuracy comes from,
 * so edit it alongside the header if you ever change a column.
 *
 * To change the sheet: edit this list, redeploy, and clear row 1 of the sheet
 * (or rewrite it to match). Nothing else in the app needs touching.
 */

export type ColumnKind = 'date' | 'text' | 'money' | 'long';

export type ColumnSpec = {
  /** Exact text in row 1 of the sheet. */
  header: string;
  /** Stable identifier used as the JSON key the model fills in. */
  key: string;
  kind: ColumnKind;
  instruction: string;
};

export const COLUMNS: ColumnSpec[] = [
  {
    header: 'Invoice Date',
    key: 'invoice_date',
    kind: 'date',
    instruction:
      'The date the invoice or receipt was issued, normalised to YYYY-MM-DD. Use the transaction/issue date, not a due date, delivery date or print date, unless only one date is shown. If the printed order is ambiguous (e.g. 03/04/2026), resolve it from other clues on the document — the supplier country, a month name elsewhere, a date sequence — and lower the confidence, saying so in the note.',
  },
  {
    header: 'Invoice Number',
    key: 'invoice_number',
    kind: 'text',
    instruction:
      'The invoice, bill, receipt or document number exactly as printed, including any letter prefix and leading zeros. Do not use the till/terminal number, the VAT registration number, the order number, or the customer account number unless that is the only reference on the document.',
  },
  {
    header: 'Supplier Name',
    key: 'supplier_name',
    kind: 'text',
    instruction:
      'The business that issued the receipt — usually the largest name at the top, or the name beside the logo. Never METCO (that is the buyer), never the cashier or salesperson. Give the trading name as printed; drop legal suffixes like LLC or Ltd only if they are not printed.',
  },
  {
    header: 'Description',
    key: 'description',
    kind: 'long',
    instruction:
      'A short factual summary of what was purchased, taken from the line items. Keep quantities and units where they are printed (e.g. "Diesel 250 L", "2x tyre 265/70R16, wheel balancing"). Do not add commentary or guess at a purpose. If there are many line items, list the main ones separated by commas.',
  },
  {
    header: 'Amount',
    key: 'amount',
    kind: 'money',
    instruction:
      'The final total actually payable — the grand total after tax and after any discount, not the subtotal and not an individual line. Digits with a decimal point only: no currency symbol, no thousands separators. If the decimal point is not clearly visible, treat the document as unreliable rather than guessing the magnitude.',
  },
];

export const HEADERS: string[] = COLUMNS.map((c) => c.header);
export const KEYS: string[] = COLUMNS.map((c) => c.key);

export function specFor(key: string): ColumnSpec | undefined {
  return COLUMNS.find((c) => c.key === key);
}
