import type { ResultsSummaryProps } from './model-results-summary';
import './results-summary.scss';

/** Shows the matches and the active filters at the left and the sort at the right. */
export function ResultsSummary({ text, sort, onOpenFilters }: ResultsSummaryProps) {
  return (
    <div className="results-summary">
      <span className="results-summary__text">{text}</span>
      {sort && (
        <button type="button" className="results-summary__sort" onClick={onOpenFilters}>
          {sort}
        </button>
      )}
    </div>
  );
}
