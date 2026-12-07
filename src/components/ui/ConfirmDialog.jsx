import { useState } from 'react';
import Modal from './Modal';

export default function ConfirmDialog({
  isOpen,
  onClose,
  title = 'Confirmar Acción',
  message,
  onConfirm,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'primary',
}) {
  const [confirming, setConfirming] = useState(false);

  const handleConfirm = async () => {
    if (confirming) return;
    try {
      setConfirming(true);
      await onConfirm?.();
    } finally {
      setConfirming(false);
      onClose?.();
    }
  };

  const confirmBtnClass = variant === 'danger' ? 'btn btn-danger' : 'btn btn-primary';

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !confirming && onClose?.()}
      title={title}
    >
      <p style={{ marginBottom: '1.5rem', color: 'var(--text-main)' }}>{message}</p>
      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={confirming}
          onClick={() => onClose?.()}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={confirmBtnClass}
          disabled={confirming}
          onClick={handleConfirm}
        >
          {confirming ? 'Procesando...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
