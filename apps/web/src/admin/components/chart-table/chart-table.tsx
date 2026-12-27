import './chart-table.scss';

import type { ChartTableProps } from './model-chart-table';

/** Shows the values of a chart as a table. */
export function ChartTable({ columns, rows }: ChartTableProps) {
  return (
    <div className="chart-table">
      <table className="chart-table__table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th className="chart-table__cell" scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              <th className="chart-table__cell" scope="row">
                {row.label}
              </th>
              {row.values.map((value, column) => (
                <td className="chart-table__cell" key={column}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
