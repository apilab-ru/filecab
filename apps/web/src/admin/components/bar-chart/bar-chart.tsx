import './bar-chart.scss';

import { ChartLegend } from '../chart-legend/chart-legend';
import { CHART_SIZE, MAX_X_LABELS, type BarChartProps } from './model-bar-chart';

/** Draws stacked vertical bars with axes, a legend and a tooltip for each part. */
export function BarChart({ label, series, bars, xLabel, yLabel, limitLabel }: BarChartProps) {
  const { width, height, left, top, right, bottom } = CHART_SIZE;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const totals = bars.map((bar) => bar.values.reduce((sum, value) => sum + value, 0));
  const max = Math.max(1, ...totals, ...bars.map((bar) => bar.limit ?? 0));
  const slot = plotWidth / Math.max(1, bars.length);
  const barWidth = Math.min(slot * 0.8, 40);
  const step = Math.ceil(bars.length / MAX_X_LABELS);
  const y = (value: number) => top + plotHeight - (value / max) * plotHeight;

  return (
    <div className="bar-chart">
      <svg
        className="bar-chart__graphic"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={label}
      >
        {[0, max].map((tick) => (
          <g key={tick}>
            <line
              className="bar-chart__grid"
              x1={left}
              x2={width - right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="bar-chart__tick" x={left - 6} y={y(tick) + 4} textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        <text className="bar-chart__axis" x={0} y={12}>
          {yLabel}
        </text>
        <text
          className="bar-chart__axis"
          x={left + plotWidth / 2}
          y={height - 4}
          textAnchor="middle"
        >
          {xLabel}
        </text>
        {bars.map((bar, index) => {
          const x = left + index * slot + (slot - barWidth) / 2;
          let base = 0;

          return (
            <g key={index}>
              {series.map((part, position) => {
                const value = bar.values[position] ?? 0;
                base += value;

                return value ? (
                  <rect
                    key={part.key}
                    x={x}
                    y={y(base)}
                    width={barWidth}
                    height={(value / max) * plotHeight}
                    fill={part.color}
                  >
                    <title>{`${bar.label} · ${part.label}: ${value}`}</title>
                  </rect>
                ) : null;
              })}
              {bar.limit !== undefined && (
                <line
                  className="bar-chart__limit"
                  x1={left + index * slot}
                  x2={left + (index + 1) * slot}
                  y1={y(bar.limit)}
                  y2={y(bar.limit)}
                >
                  <title>{`${bar.label} · ${limitLabel}: ${bar.limit}`}</title>
                </line>
              )}
              {index % step === 0 && (
                <text
                  className="bar-chart__tick"
                  x={x + barWidth / 2}
                  y={top + plotHeight + 16}
                  textAnchor="middle"
                >
                  {bar.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <ChartLegend series={series} />
      {limitLabel && <p className="bar-chart__note">{limitLabel}</p>}
    </div>
  );
}
