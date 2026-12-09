'use client';

import { AlertCircle, Info } from 'lucide-react';

export function InlineError({ message, suggestion, className = '' }: {
  message?: string | null;
  suggestion?: string;
  className?: string;
}) {
  if (!message) return null;
  return (
    <div role="alert" aria-live="polite" className={`mt-2 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 ${className}`}>
      <AlertCircle size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p>{message}</p>
        {suggestion && <p className="mt-1 flex items-start gap-1 text-xs text-red-700"><Info size={13} className="mt-0.5 shrink-0" />{suggestion}</p>}
      </div>
    </div>
  );
}
