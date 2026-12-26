export type DayPickerProps = { value: string; min: string; max?: string; onPick: (day: string) => void; onClose: () => void };
/** Noon on that day, on this phone's clock. */
export const local = (day: string) => new Date(`${day}T12:00:00`);
