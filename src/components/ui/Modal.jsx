import { X, Calculator } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { useStore } from '../../store/useStore';

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  closeOnOverlayClick = false,
  showCalculator = true,
}) {
  const openCalculator = useStore(state => state.openCalculator);
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const isOutside = (e, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const handlePointerDown = (e) => {
    if (!closeOnOverlayClick || !dialogRef.current) return;
    pressedOutsideRef.current = isOutside(e, dialogRef.current);
  };

  const handlePointerUp = (e) => {
    if (!closeOnOverlayClick || !dialogRef.current) return;
    if (pressedOutsideRef.current && isOutside(e, dialogRef.current)) {
      dialogRef.current.close();
    }
    pressedOutsideRef.current = false;
  };

  const handleDialogClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    if (isOpen) {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {isOpen && (
        <div className="modal-content" onClick={e => e.stopPropagation()}>
          <div className="modal-header">
            <h1 id={titleId} className="modal-title">{title}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {showCalculator && (
                <button
                  className="modal-close"
                  onClick={() => openCalculator()}
                  type="button"
                  title="Calculadora (F2)"
                  aria-label="Abrir calculadora"
                >
                  <Calculator size={18} />
                </button>
              )}
              <button
                className="modal-close"
                onClick={() => dialogRef.current?.close()}
                type="button"
                aria-label="Cerrar"
              >
                <X size={20} />
              </button>
            </div>
          </div>
          <div className="modal-body">
            {children}
          </div>
        </div>
      )}
    </dialog>
  );
}
