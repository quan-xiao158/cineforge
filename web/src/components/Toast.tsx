import { AlertCircle, CheckCircle2 } from "lucide-react";

export interface ToastMessage {
  id: number;
  text: string;
  isError?: boolean;
}

export function Toast({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`toast-pill ${toast.isError ? "error" : ""}`}
    >
      {toast.isError ? <AlertCircle size={16} /> : <CheckCircle2 size={16} style={{ color: "var(--cf-cyan)" }} />}
      <span>{toast.text}</span>
    </div>
  );
}
