import { AlertTriangle } from "lucide-react";
import { Modal } from "./Modal";
import { Button } from "./Button";
const ConfirmModal = ({
  isOpen,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  isLoading = false,
  onConfirm,
  onCancel
}) => {
  return <Modal isOpen={isOpen} onClose={isLoading ? () => {
  } : onCancel} title={title} maxWidth="sm">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <div
    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${variant === "danger" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}`}
  >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <p className="text-sm text-stone-700 leading-relaxed pt-1">{message}</p>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100">
          <Button
    type="button"
    variant="outline"
    size="sm"
    onClick={onCancel}
    disabled={isLoading}
  >
            {cancelLabel}
          </Button>
          <Button
    type="button"
    variant={variant === "danger" ? "danger" : "primary"}
    size="sm"
    onClick={onConfirm}
    isLoading={isLoading}
  >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>;
};
export {
  ConfirmModal
};
