import { Link } from 'react-router';

type BrandProps = {
  to?: string;
  compact?: boolean;
};

/** Shared MinePanel identity link for the hosted registry and panel shell. */
export const Brand = ({ to = '/', compact = false }: BrandProps): React.JSX.Element => (
  <Link
    className={`pwa-brand ${compact ? 'pwa-brand--compact' : ''}`}
    to={to}
    aria-label="MinePanel home"
  >
    <img src="/icons/icon-512.png" alt="" width={42} height={42} />
    <span className="brand-wordmark">
      <span className="text-accent">Mine</span>
      <span className="text-warning">Panel</span>
    </span>
  </Link>
);
