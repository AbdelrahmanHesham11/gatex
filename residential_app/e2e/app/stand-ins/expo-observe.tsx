import type { ReactNode } from 'react';

// Crash reports. Here a crash must fail the test, so it goes to the console and isn't caught.
export const Observe = { configure() {}, reportError(error: unknown) { console.error('APP ERROR', error); } };
export const ObserveErrorBoundary = ({ children }: { children: ReactNode }) => children;
