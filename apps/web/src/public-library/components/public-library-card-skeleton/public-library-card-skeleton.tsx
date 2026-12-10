import './public-library-card-skeleton.scss';

/** Reserves the space of one public library card while the list loads. */
export function PublicLibraryCardSkeleton() {
  return (
    <div className="public-library-card-skeleton">
      <div className="public-library-card-skeleton__header">
        <span className="public-library-card-skeleton__avatar" />
        <span className="public-library-card-skeleton__name" />
      </div>
      <span className="public-library-card-skeleton__counts" />
      <span className="public-library-card-skeleton__posters" />
      <span className="public-library-card-skeleton__watching" />
    </div>
  );
}
