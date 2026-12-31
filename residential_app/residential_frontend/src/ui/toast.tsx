import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon } from './icon';

const Context = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(Context);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);
  return <Context value={(text) => setToast({ text })}>{children}<div role="status">{toast && <div className="toast"><Icon name="check" />{toast.text}</div>}</div></Context>;
}
