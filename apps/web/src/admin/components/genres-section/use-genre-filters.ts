import { useSearchParams } from 'react-router-dom';
import { GENRE_PROVIDER_OPTIONS } from '../../models/genre-provider-options';
import { ALL_PROVIDERS } from '../history-section/model-history-section';
import { GenreReviewStatus } from './model-genres-section';

/** Keeps the genre review filters in the URL query. A default value has no parameter. */
export function useGenreFilters() {
  const [parameters, setParameters] = useSearchParams();
  const provider: string =
    GENRE_PROVIDER_OPTIONS.find(({ value }) => value === parameters.get('provider'))?.value ??
    ALL_PROVIDERS;
  const status =
    Object.values(GenreReviewStatus).find((value) => value === parameters.get('status')) ??
    GenreReviewStatus.All;
  const update = (name: string, value: string, fallback: string) => {
    setParameters(
      (current) => {
        const next = new URLSearchParams(current);

        if (value === fallback) next.delete(name);
        else next.set(name, value);

        return next;
      },
      { replace: true },
    );
  };

  return {
    provider,
    status,
    setProvider: (value: string) => update('provider', value, ALL_PROVIDERS),
    setStatus: (value: GenreReviewStatus) => update('status', value, GenreReviewStatus.All),
  };
}
