/** Tiny app-wide toast bus. `ToastHost` (mounted in the root layout) listens. */
export type ToastAction = { label: string; onPress: () => void };
export type ToastMessage = { message: string; action?: ToastAction };
type Listener = (t: ToastMessage) => void;

const listeners = new Set<Listener>();

/** Show a short message; pass `action` for e.g. "Undo". */
export function showToast(message: string, action?: ToastAction): void {
  listeners.forEach((l) => l({ message, action }));
}

export function subscribeToast(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
