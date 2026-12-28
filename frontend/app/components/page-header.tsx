import type { ReactNode } from 'react';

/**
 * The header every screen uses (the dashboard keeps its larger hero):
 * small uppercase eyebrow, Georgia title, one short paragraph, optional actions.
 */
export function PageHeader({ eyebrow, title, lede, actions }: { eyebrow: string; title: ReactNode; lede?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title">{title}</h1>
        {lede && <p className="page-lede">{lede}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
