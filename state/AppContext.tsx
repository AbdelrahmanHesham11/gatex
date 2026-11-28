import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  compoundPasses,
  deliveryKinds,
  GATES,
  resident,
  seedPasses,
  seedScans,
  seedTimeline,
  type Gate,
  type Pass,
  type PassType,
  type Role,
  type Scan,
  type ScanOutcome,
  type TimelineEvent,
} from '../data/mock';
import { generateCode, passStatus } from '../lib/format';

export interface NewPassInput {
  visitor: string;
  phone: string;
  type: PassType;
  validFrom: number;
  validTo: number;
  gates: Gate[];
  notes?: string;
}

interface AppState {
  role: Role;
  setRole: (role: Role) => void;
  now: number;
  passes: Pass[];
  scans: Scan[];
  timeline: TimelineEvent[];
  getPass: (id: string) => Pass | undefined;
  createPass: (input: NewPassInput) => Pass;
  revokePass: (id: string) => void;
  simulateScan: () => Scan;
  logDelivery: (gate: Gate) => TimelineEvent;
}

const AppContext = createContext<AppState | null>(null);

const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function AppProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>('resident');
  const [now, setNow] = useState(() => Date.now());
  const [passes, setPasses] = useState<Pass[]>(() => [...seedPasses].sort((a, b) => b.issuedAt - a.issuedAt));
  const [scans, setScans] = useState<Scan[]>(seedScans);
  const [timeline, setTimeline] = useState<TimelineEvent[]>(seedTimeline);
  const lastOutcome = useRef<ScanOutcome>(seedScans[0].outcome);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const getPass = useCallback(
    (id: string) => passes.find((p) => p.id === id) ?? compoundPasses.find((p) => p.id === id),
    [passes],
  );

  const createPass = useCallback((input: NewPassInput) => {
    const pass: Pass = {
      ...input,
      id: uid('p'),
      code: generateCode(),
      issuedAt: Date.now(),
      unit: resident.unit,
    };
    setPasses((prev) => [pass, ...prev]);
    return pass;
  }, []);

  const revokePass = useCallback((id: string) => {
    setPasses((prev) => prev.map((p) => (p.id === id ? { ...p, revoked: true } : p)));
  }, []);

  const pushEvent = useCallback((event: Omit<TimelineEvent, 'id'>) => {
    const full = { ...event, id: uid('t') };
    setTimeline((prev) => [...prev, full].sort((a, b) => a.at - b.at));
    return full;
  }, []);

  const simulateScan = useCallback(() => {
    const at = Date.now();
    const pool = [...passes, ...compoundPasses];
    const buckets: Record<ScanOutcome, Pass[]> = {
      Valid: pool.filter((p) => passStatus(p, at) === 'Active' && at >= p.validFrom),
      Expired: pool.filter((p) => !p.revoked && at > p.validTo),
      Denied: pool.filter((p) => p.revoked),
    };
    const options = (Object.keys(buckets) as ScanOutcome[]).filter(
      (o) => buckets[o].length > 0 && o !== lastOutcome.current,
    );
    const outcome = options.length > 0 ? pick(options) : lastOutcome.current;
    const candidates = buckets[outcome];
    const own = candidates.filter((p) => p.unit === resident.unit);
    const pass = own.length > 0 && Math.random() < 0.6 ? pick(own) : pick(candidates);
    const gate = pick(pass.gates.length > 0 ? pass.gates : GATES);
    const scan: Scan = { id: uid('s'), passId: pass.id, outcome, gate, at };

    lastOutcome.current = outcome;
    setScans((prev) => [scan, ...prev]);

    if (pass.unit === resident.unit) {
      if (outcome === 'Valid') {
        setPasses((prev) => prev.map((p) => (p.id === pass.id && !p.usedAt ? { ...p, usedAt: at } : p)));
        pushEvent({ at, kind: 'arrival', title: `${pass.visitor} arrived`, detail: `${pass.type} · ${gate}` });
      } else {
        pushEvent({
          at,
          kind: 'denied',
          title: `Entry denied · ${pass.visitor}`,
          detail: `${outcome === 'Expired' ? 'Pass expired' : 'Pass revoked'} · ${gate}`,
        });
      }
    }
    return scan;
  }, [passes, pushEvent]);

  const logDelivery = useCallback(
    (gate: Gate) =>
      pushEvent({
        at: Date.now(),
        kind: 'delivery',
        title: `Delivery logged at ${gate}`,
        detail: `${pick(deliveryKinds)} · held at gate`,
      }),
    [pushEvent],
  );

  const value = useMemo<AppState>(
    () => ({
      role,
      setRole,
      now,
      passes,
      scans,
      timeline,
      getPass,
      createPass,
      revokePass,
      simulateScan,
      logDelivery,
    }),
    [role, now, passes, scans, timeline, getPass, createPass, revokePass, simulateScan, logDelivery],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
