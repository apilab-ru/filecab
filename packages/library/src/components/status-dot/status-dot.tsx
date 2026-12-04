import type { StatusDotProps } from './model-status-dot';
import './status-dot.scss';

/** Shows the colored dot of a status next to its label. */
export function StatusDot({ status }: StatusDotProps) {
  return <span className={`status-dot status-dot--${status ?? 'none'}`} aria-hidden="true" />;
}
