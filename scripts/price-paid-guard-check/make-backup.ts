// Writes a backup holding one receipt lot split by price paid, made by the app's own code (no form
// creates one yet: the receipt reader will). Run by run.sh: npx jiti make-backup.ts <file>
import { writeFileSync } from 'node:fs';
import { createBackup } from '../../src/data/backup';
import { createLot } from '../../src/domain/lots';
import { defaultSettings, emptyData } from '../../src/domain/types';

const { data } = createLot(
  emptyData(),
  {
    name: 'Thrift store receipt',
    purchasePrice: 40,
    extraCosts: [{ label: 'Sales tax', amount: 4 }],
    purchaseDate: '2026-10-01',
    source: 'Northside Thrift',
    notes: '',
    method: 'price_paid',
    lines: [
      { name: 'Brass lamp', quantity: 1, estimatedUnitValue: null, pricePaid: 10 },
      { name: 'Wool jacket', quantity: 3, estimatedUnitValue: null, pricePaid: 30 },
    ],
  },
  { now: new Date('2026-10-01T12:00:00Z') },
);
const file = createBackup('real', { ...defaultSettings(), onboarded: true }, data, []);
if (file.version !== 2) throw new Error(`expected a version-2 backup, got ${file.version}`);
writeFileSync(process.argv[2], JSON.stringify(file));
