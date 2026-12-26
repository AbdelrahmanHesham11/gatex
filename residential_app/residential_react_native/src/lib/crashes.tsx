import { isRunningInExpoGo } from 'expo';
import type { ObserveErrorBoundaryProps } from 'expo-observe';
import type { ReactNode } from 'react';
import { ApiError, OfflineError } from './api';

// Loading the package already records crashes and errors nobody caught. They go to Expo, under Observe > Errors.
// Expo Go doesn't have it, and stops when it is loaded there.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const observe = isRunningInExpoGo() ? null : (require('expo-observe') as typeof import('expo-observe'));
// Only errors are sent, not how fast screens open. Nothing says who the resident is: never add a name, number or id here.
observe?.Observe.configure({ sampleRate: 0, errorSampleRate: 1 });

/** Reports a screen that breaks, and shows the fallback in its place. */
export const CatchCrashes: (props: ObserveErrorBoundaryProps) => ReactNode = observe
  ? ({ children, fallback }) => <observe.ObserveErrorBoundary fallback={fallback}>{children}</observe.ObserveErrorBoundary>
  : ({ children }) => children;

// The address of a picked file has its name in it, such as "passport of Mona.pdf"
const withoutFiles = (text: string) => text.replace(/\b(file|content|ph|assets-library):\/\/[^\s'")]+/g, '[file]');

/** For errors the app survives. No connection, or a refusal from the server, is not a fault in the app. */
export function reportError(error: unknown) {
  if (error instanceof ApiError || error instanceof OfflineError) return;
  const report = new Error(withoutFiles(error instanceof Error ? error.message : String(error)));
  if (error instanceof Error) {
    report.name = error.name;
    report.stack = error.stack && withoutFiles(error.stack);
  }
  observe?.Observe.reportError(report);
}
