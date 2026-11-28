export type Role = 'resident' | 'security';

export type PassType = 'Guest' | 'Delivery' | 'Contractor' | 'Family';
export type PassStatus = 'Active' | 'Used' | 'Expired' | 'Revoked';
export type Gate = 'Gate 1' | 'Gate 3' | 'Service Gate' | 'North Gate';
export type ScanOutcome = 'Valid' | 'Expired' | 'Denied';

export interface Pass {
  id: string;
  code: string;
  visitor: string;
  phone: string;
  type: PassType;
  validFrom: number;
  validTo: number;
  gates: Gate[];
  issuedAt: number;
  unit: string;
  notes?: string;
  plate?: { ar: string; latin: string };
  usedAt?: number;
  revoked?: boolean;
}

export interface Scan {
  id: string;
  passId: string;
  outcome: ScanOutcome;
  gate: Gate;
  at: number;
}

export type TimelineKind = 'delivery' | 'arrival' | 'expected' | 'denied';

export interface TimelineEvent {
  id: string;
  at: number;
  kind: TimelineKind;
  title: string;
  detail?: string;
}

export interface Resident {
  name: string;
  compound: string;
  unit: string;
}

export interface GuardPost {
  compound: string;
  gate: Gate;
}

export const PASS_TYPES: PassType[] = ['Guest', 'Delivery', 'Contractor', 'Family'];
export const GATES: Gate[] = ['Gate 1', 'Gate 3', 'Service Gate', 'North Gate'];

export const resident: Resident = {
  name: 'Ahmed Mostafa',
  compound: 'Mivida',
  unit: 'B-1204',
};

export const guardPost: GuardPost = {
  compound: 'Mivida',
  gate: 'Gate 1',
};

export const SESSION_START = Date.now();

const MIN = 60_000;
const HOUR = 60 * MIN;

function dayAt(dayOffset: number, hour: number, minute = 0): number {
  const d = new Date(SESSION_START);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

function floorToHalfHour(ts: number): number {
  const d = new Date(ts);
  d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
  return d.getTime();
}

function roundToHour(ts: number): number {
  const d = new Date(ts);
  if (d.getMinutes() >= 30) d.setHours(d.getHours() + 1);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}

const contractorExpected = roundToHour(SESSION_START + 2 * HOUR);
const nourArrived = SESSION_START - 55 * MIN;

export const seedPasses: Pass[] = [
  {
    id: 'p-nour',
    code: 'A7K2QX',
    visitor: 'Abdo Hesham',
    phone: '+20 100 482 1937',
    type: 'Guest',
    validFrom: floorToHalfHour(SESSION_START - 2 * HOUR),
    validTo: dayAt(0, 23, 30),
    gates: ['Gate 1', 'North Gate'],
    issuedAt: SESSION_START - 3 * HOUR,
    unit: resident.unit,
    usedAt: nourArrived,
  },
  {
    id: 'p-karim',
    code: 'K9M4TB',
    visitor: 'Karim El-Banna',
    phone: '+20 122 610 4458',
    type: 'Contractor',
    validFrom: contractorExpected - 30 * MIN,
    validTo: contractorExpected + 4 * HOUR,
    gates: ['Service Gate'],
    issuedAt: SESSION_START - 26 * HOUR,
    unit: resident.unit,
    notes: 'Kitchen plumbing. Bring own tools.',
    plate: { ar: 'س ط ص 4821', latin: 'STP 4821' },
  },
  {
    id: 'p-yasmine',
    code: 'F3R8WN',
    visitor: 'Yasmine Fahmy',
    phone: '+20 111 905 2716',
    type: 'Family',
    validFrom: dayAt(-2, 8),
    validTo: dayAt(5, 23, 59),
    gates: ['Gate 1', 'Gate 3', 'North Gate'],
    issuedAt: dayAt(-2, 7, 42),
    unit: resident.unit,
  },
  {
    id: 'p-salma-old',
    code: 'H6T2LZ',
    visitor: 'Salma Hosny',
    phone: '+20 101 337 8842',
    type: 'Guest',
    validFrom: dayAt(-6, 19),
    validTo: dayAt(-6, 23),
    gates: ['Gate 1'],
    issuedAt: dayAt(-6, 15, 10),
    unit: resident.unit,
    usedAt: dayAt(-6, 19, 24),
  },
  {
    id: 'p-delivery-old',
    code: 'D2P7CV',
    visitor: 'Omar Abdelaziz',
    phone: '+20 155 204 7731',
    type: 'Delivery',
    validFrom: dayAt(-11, 12),
    validTo: dayAt(-11, 14),
    gates: ['Gate 3'],
    issuedAt: dayAt(-11, 11, 48),
    unit: resident.unit,
    notes: 'Cash on delivery · EGP 250',
    usedAt: dayAt(-11, 12, 37),
  },
  {
    id: 'p-karim-revoked',
    code: 'R4X9JE',
    visitor: 'Karim El-Banna',
    phone: '+20 122 610 4458',
    type: 'Contractor',
    validFrom: dayAt(-20, 9),
    validTo: dayAt(-20, 17),
    gates: ['Service Gate'],
    issuedAt: dayAt(-21, 18, 5),
    unit: resident.unit,
    notes: 'AC service. Quote EGP 1,450.',
    revoked: true,
  },
  {
    id: 'p-nour-expired',
    code: 'N8B3GU',
    visitor: 'Abdo Hesham',
    phone: '+20 100 482 1937',
    type: 'Guest',
    validFrom: dayAt(-33, 18),
    validTo: dayAt(-33, 23),
    gates: ['Gate 1'],
    issuedAt: dayAt(-34, 21, 12),
    unit: resident.unit,
  },
  {
    id: 'p-yasmine-old',
    code: 'Y5W2HS',
    visitor: 'Yasmine Fahmy',
    phone: '+20 111 905 2716',
    type: 'Family',
    validFrom: dayAt(-41, 10),
    validTo: dayAt(-38, 22),
    gates: ['Gate 1', 'North Gate'],
    issuedAt: dayAt(-41, 9, 3),
    unit: resident.unit,
    usedAt: dayAt(-41, 11, 15),
  },
  {
    id: 'p-delivery-older',
    code: 'M7Q4KA',
    visitor: 'Salma Hosny',
    phone: '+20 101 337 8842',
    type: 'Delivery',
    validFrom: dayAt(-58, 13),
    validTo: dayAt(-58, 15),
    gates: ['Gate 3', 'Service Gate'],
    issuedAt: dayAt(-58, 12, 30),
    unit: resident.unit,
    usedAt: dayAt(-58, 13, 52),
  },
];

export const compoundPasses: Pass[] = [
  {
    id: 'c-omar',
    code: 'T8V3NP',
    visitor: 'Omar Abdelaziz',
    phone: '+20 155 204 7731',
    type: 'Delivery',
    validFrom: floorToHalfHour(SESSION_START - HOUR),
    validTo: floorToHalfHour(SESSION_START + 3 * HOUR),
    gates: ['Gate 3', 'Service Gate'],
    issuedAt: SESSION_START - 70 * MIN,
    unit: 'V-38',
  },
  {
    id: 'c-salma',
    code: 'S2J6EW',
    visitor: 'Salma Hosny',
    phone: '+20 101 337 8842',
    type: 'Guest',
    validFrom: dayAt(-1, 17),
    validTo: dayAt(-1, 22),
    gates: ['Gate 1'],
    issuedAt: dayAt(-1, 12, 20),
    unit: 'A-702',
  },
  {
    id: 'c-karim',
    code: 'L4C9UR',
    visitor: 'Karim El-Banna',
    phone: '+20 122 610 4458',
    type: 'Contractor',
    validFrom: dayAt(-3, 9),
    validTo: dayAt(2, 18),
    gates: ['Service Gate'],
    issuedAt: dayAt(-3, 8, 15),
    unit: 'C-509',
    plate: { ar: 'م ن ر 7352', latin: 'MNR 7352' },
    revoked: true,
  },
];

export const seedScans: Scan[] = [
  { id: 's-1', passId: 'c-omar', outcome: 'Valid', gate: 'Gate 3', at: SESSION_START - 12 * MIN },
  { id: 's-2', passId: 'c-salma', outcome: 'Expired', gate: 'Gate 1', at: SESSION_START - 38 * MIN },
  { id: 's-3', passId: 'p-nour', outcome: 'Valid', gate: 'Gate 1', at: nourArrived },
  { id: 's-4', passId: 'c-karim', outcome: 'Denied', gate: 'Service Gate', at: SESSION_START - 2 * HOUR },
];

export const seedTimeline: TimelineEvent[] = [
  {
    id: 't-1',
    at: SESSION_START - 2 * HOUR - 10 * MIN,
    kind: 'delivery',
    title: 'Delivery logged at Gate 3',
    detail: 'Pharmacy order · held at gate',
  },
  {
    id: 't-2',
    at: nourArrived,
    kind: 'arrival',
    title: 'Abdo Hesham arrived',
    detail: 'Guest · Gate 1',
  },
  {
    id: 't-3',
    at: contractorExpected,
    kind: 'expected',
    title: 'Contractor expected',
    detail: 'Karim El-Banna · Service Gate',
  },
];

export const deliveryKinds: string[] = [
  'Grocery order',
  'Parcel · 2 items',
  'Pharmacy order',
  'Restaurant order',
  'Dry cleaning drop-off',
];

export const copy = {
  historyEmpty: 'No passes yet.',
  historyEmptyFiltered: 'No passes of this type yet.',
  noActivePass: 'No active pass right now.',
  todayEmpty: 'Nothing logged at the gate today.',
  scanNext: 'Scan next',
  shareMessage: (visitor: string, code: string, compound: string, window: string) =>
    `${visitor}, your GateX pass for ${compound}.\nCode: ${code}\nValid: ${window}\nShow the QR at the gate.`,
};
