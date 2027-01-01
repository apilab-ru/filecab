import { useSearchParams } from 'react-router-dom';
import { readMarkList, readMarkRequest, writeMarkFilters } from '../../domain/mark-route';
import { MarkFilterBar } from '../mark-filter-bar/mark-filter-bar';
import { MarkLists } from '../mark-lists/mark-lists';
import { MarkMarking } from '../mark-marking/mark-marking';
import type { MarkReadyProps } from './model-mark-ready';

/** Shows a private list or the marking views of the category. */
export function MarkReady({ category, data }: MarkReadyProps) {
  const [parameters, setParameters] = useSearchParams();
  const list = readMarkList(parameters);
  const request = readMarkRequest(category, parameters);

  return (
    <>
      <MarkFilterBar
        category={category}
        filters={{ ...request, list }}
        onChange={(filters) =>
          setParameters(writeMarkFilters(parameters, filters), { replace: filters.list === list })
        }
      />
      {list ? (
        <MarkLists
          kind={list}
          category={category}
          data={data}
          onBack={() => setParameters(writeMarkFilters(parameters, { ...request, list: null }))}
        />
      ) : (
        <MarkMarking request={request} data={data} />
      )}
    </>
  );
}
