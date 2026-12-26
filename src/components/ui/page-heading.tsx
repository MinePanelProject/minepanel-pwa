type PageHeadingProps = {
  kicker: string;
  title: string;
  description?: string;
  id?: string;
};

/** Page-level heading used by registry, panel and compatibility surfaces. */
export const PageHeading = ({
  kicker,
  title,
  description,
  id,
}: PageHeadingProps): React.JSX.Element => (
  <div className="pwa-page-heading">
    <p className="pwa-page-kicker">{kicker}</p>
    <h1 className="pwa-page-title" id={id}>
      {title}
    </h1>
    {description ? <p className="pwa-page-description">{description}</p> : null}
  </div>
);
