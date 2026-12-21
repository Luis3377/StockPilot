import type { ReactNode } from 'react';
import { cn } from './cn';

/**
 * A message for when there's nothing to show. `level={1}` when it stands in for a whole page (a record
 * that doesn't exist, an unknown address), so the page still has a main heading for screen readers.
 */
export function EmptyState({
  icon,
  title,
  children,
  actions,
  className,
  level = 3,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
  level?: 1 | 2 | 3;
}) {
  const Heading = `h${level}` as const;
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon && <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">{icon}</div>}
      <Heading className="text-base font-semibold text-ink">{title}</Heading>
      {children && <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}
