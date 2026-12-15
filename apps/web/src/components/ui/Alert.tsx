import type { ReactNode } from 'react';

interface AlertProps {
  tone: 'error' | 'success';
  children: ReactNode;
}

/**
 * Statusmelding die screenreaders direct voorlezen (fout) of beleefd melden (succes).
 * Een zacht getint vlak zonder gekleurde zijstreep (DESIGN.md, verboden patronen).
 */
export function Alert({ tone, children }: AlertProps) {
  const styles =
    tone === 'error' ? 'bg-qw-danger-soft text-qw-danger' : 'bg-qw-soft text-qw-forest';
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-qw px-4 py-3 text-qw-meta font-medium ${styles}`}
    >
      {children}
    </div>
  );
}
