import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [isConfirming, setIsConfirming] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isConfirming, onCancel]);

  const handleConfirm = async () => {
    if (isConfirming) return;
    setIsConfirming(true);
    try {
      await onConfirm();
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-scrim/60 flex items-center justify-center p-gutter-lg"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isConfirming) onCancel();
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="animate-surface-enter w-full max-w-sm bg-surface-card border border-outline-strong rounded-md p-gutter-xl flex flex-col gap-gutter-lg"
      >
        <header className="flex items-start gap-gutter-md">
          <span className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full bg-error-container text-on-error-container">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-gutter-xs">
            <h2
              id="confirm-dialog-title"
              className="font-headline text-headline-sm text-on-surface text-balance"
            >
              {title}
            </h2>
            <p
              id="confirm-dialog-desc"
              className="font-body text-body-sm text-on-surface-muted text-pretty"
            >
              {description}
            </p>
          </div>
        </header>

        <footer className="grid grid-cols-2 gap-gutter-sm">
          <button
            type="button"
            disabled={isConfirming}
            onClick={onCancel}
            className="inline-flex items-center justify-center min-h-11 px-gutter-md rounded-[8px] bg-surface-card border border-outline-strong text-on-surface font-label text-label-md hover:bg-surface-subtle transition-colors duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isConfirming}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center justify-center min-h-11 px-gutter-md rounded-[8px] bg-error text-on-error font-label text-label-md hover:opacity-90 transition-opacity duration-120 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error disabled:opacity-50"
          >
            {isConfirming ? 'Deleting…' : confirmLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}
