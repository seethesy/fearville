'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export const DOWNLOAD = '/api/admin/ai-games/download';

/** Takes games away as a zip, with or without the questions for an LLM. */
export function Take({
  title,
  query,
  onClose,
}: {
  title: string;
  /** Which games, as the address has it. '' for all. */
  query: string;
  onClose: () => void;
}) {
  const [questions, setQuestions] = useState(false);
  const all = [query, questions && 'questions=1'].filter(Boolean).join('&');
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="action-dialog ai-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <label className="check-field">
          <input
            type="checkbox"
            checked={questions}
            onChange={(e) => setQuestions(e.target.checked)}
          />
          With the questions for an LLM’s marks
        </label>
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
          <a
            className="primary button-small"
            href={all ? `${DOWNLOAD}?${all}` : DOWNLOAD}
            download
          >
            <Download />
            Download
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
