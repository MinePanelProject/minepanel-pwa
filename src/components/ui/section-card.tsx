import { Link } from 'react-router';

type SectionCardProps = {
  to: string;
  title: string;
  detail: string;
};

/** Link card for a panel section on the overview. */
export const SectionCard = ({ to, title, detail }: SectionCardProps): React.JSX.Element => (
  <Link className="pwa-section-card" to={to}>
    <span className="pwa-section-card-top">
      <span className="pwa-section-card-title">{title}</span>
      <svg
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
        aria-hidden="true"
      >
        <path d="M6 3l5 5-5 5" />
      </svg>
    </span>
    <span className="pwa-section-card-detail">{detail}</span>
  </Link>
);
