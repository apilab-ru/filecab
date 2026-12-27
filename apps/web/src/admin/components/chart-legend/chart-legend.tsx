import './chart-legend.scss';

import type { ChartLegendProps } from './model-chart-legend';

/** Names the color of each part of a chart. */
export function ChartLegend({ series }: ChartLegendProps) {
  return (
    <ul className="chart-legend">
      {series.map(({ key, label, color }) => (
        <li className="chart-legend__item" key={key}>
          <svg className="chart-legend__swatch" viewBox="0 0 1 1" aria-hidden="true">
            <rect width="1" height="1" fill={color} />
          </svg>
          {label}
        </li>
      ))}
    </ul>
  );
}
