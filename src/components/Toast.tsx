import type { ToastMessage } from "../types";
import { Icon, type IconName } from "./Icon";

const TONE_ICON: Record<ToastMessage["tone"], IconName> = {
  default: "info",
  success: "check",
  win: "sparkle",
  error: "alert",
  info: "info",
};

export function Toast({ toast }: { toast: ToastMessage | null }) {
  if (!toast) return null;
  return (
    <div className="toast-layer" aria-live="polite" aria-atomic="true">
      <div key={toast.id} className={`toast toast--${toast.tone}`} role="status">
        <span className="toast__icon" aria-hidden="true">
          <Icon name={TONE_ICON[toast.tone]} size={18} strokeWidth={2} />
        </span>
        <span className="toast__text">{toast.text}</span>
      </div>
    </div>
  );
}
