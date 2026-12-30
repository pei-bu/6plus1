import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

const overlayStack: symbol[] = [];
let bodyLockCount = 0;
let previousBodyOverflow = "";

function useOverlayBehaviour(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const token = Symbol("overlay");
    overlayStack.push(token);
    if (bodyLockCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    bodyLockCount += 1;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && overlayStack[overlayStack.length - 1] === token) {
        event.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      const index = overlayStack.lastIndexOf(token);
      if (index >= 0) overlayStack.splice(index, 1);
      bodyLockCount = Math.max(0, bodyLockCount - 1);
      if (bodyLockCount === 0) document.body.style.overflow = previousBodyOverflow;
    };
  }, [open]);
}

interface SheetProps {
  open?: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  hideHeader?: boolean;
  closeOnBackdrop?: boolean;
}

export function Sheet({
  open = true,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  className = "",
  hideHeader = false,
  closeOnBackdrop = true,
}: SheetProps) {
  useOverlayBehaviour(open, onClose);
  if (!open) return null;
  return createPortal(
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <section className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet__grab" aria-hidden="true" />
        {!hideHeader ? (
          <header className="sheet__header">
            <div className="sheet__heading">
              {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
              <h2 className="sheet__title">{title}</h2>
            </div>
            <button type="button" className="icon-button" onClick={onClose} aria-label="关闭">
              <Icon name="close" size={22} />
            </button>
          </header>
        ) : null}
        <div className="sheet__body">{children}</div>
        {footer ? <footer className="sheet__footer">{footer}</footer> : null}
      </section>
    </div>,
    document.body,
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "确认",
  cancelLabel = "取消",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Sheet open={open} onClose={onCancel} title={title} className="sheet--confirm" closeOnBackdrop={!busy}>
      <div className="confirm-body">{message}</div>
      <div className="confirm-actions">
        <button type="button" className="button button--ghost" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`button ${tone === "danger" ? "button--danger" : "button--primary"}`}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? "处理中…" : confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}

export { useOverlayBehaviour };
