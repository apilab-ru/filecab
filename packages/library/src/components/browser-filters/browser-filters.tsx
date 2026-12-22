import { Select } from '@filecab/ui';
import { SearchField } from '../search-field/search-field';
import type { BrowserFiltersProps } from './model-browser-filters';
import './browser-filters.scss';

/** Renders the same toolbar for library and catalog filter configurations. */
export function BrowserFilters({
  query,
  queryLabel,
  onQueryChange,
  filters,
  disabled,
  actions,
}: BrowserFiltersProps) {
  return (
    <fieldset className="library-browser__toolbar" disabled={disabled}>
      <SearchField
        className="library-browser__search"
        inputClassName="library-browser__search-input"
        value={query}
        label={queryLabel}
        onChange={onQueryChange}
      />
      {filters.map((filter) =>
        filter.options ? (
          <Select
            key={filter.key}
            className="library-browser__filter"
            aria-label={filter.label}
            placeholder={filter.label}
            value={filter.value}
            disabled={filter.disabled}
            options={filter.options}
            onValueChange={filter.onChange}
          />
        ) : (
          <input
            key={filter.key}
            className="library-browser__filter"
            aria-label={filter.label}
            placeholder={filter.label}
            inputMode="numeric"
            value={filter.value ?? ''}
            disabled={filter.disabled}
            onChange={(event) => filter.onChange(event.target.value)}
          />
        ),
      )}
      {actions}
    </fieldset>
  );
}
