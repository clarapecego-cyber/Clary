import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { CLARA_CV_PDF_PATH, CLARA_CONTACT } from '../data/claraProfile';

interface CvPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  closeLabel: string;
  downloadLabel: string;
}

export function CvPreviewModal({
  isOpen,
  onClose,
  closeLabel,
  downloadLabel,
}: CvPreviewModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/60 p-4 backdrop-blur-[2px] sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={`${CLARA_CONTACT.fullName} — Curriculum Vitae`}
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#1E1B18]/15 bg-[#FCF9F4]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#1E1B18]/10 px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate font-serif text-2xl font-medium text-[#1E1B18]">
              {CLARA_CONTACT.fullName}
            </h2>
            <p className="truncate text-xs text-[#5E564D]">
              Curriculum Vitae · English Edition
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={CLARA_CV_PDF_PATH}
              download="Clara_De_Sousa_Pecego_CV.pdf"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#1E1B18]/15 bg-[#F7F3EC] px-4 py-2 text-xs font-medium text-[#1E1B18] transition-colors hover:bg-[#EFE8DC] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{downloadLabel}</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[#1E1B18]/15 text-[#1E1B18] transition-colors hover:bg-[#EFE8DC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="flex-1 bg-[#EFE8DC]">
          <iframe
            src={CLARA_CV_PDF_PATH}
            title="Clara De Sousa Pecego Curriculum Vitae PDF"
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}
