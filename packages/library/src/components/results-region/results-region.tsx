import { useRef } from 'react';
import { useHeadroom } from '../../hooks/use-headroom';
import type { ResultsRegionProps } from './model-results-region';
import './results-region.scss';

/**
 * Shows the controls above the scrolling results. In the mobile layout, the controls stay at the
 * top of the results, hide on a scroll down and return on a scroll up.
 */
export function ResultsRegion({ mobile, controls, children, regionRef }: ResultsRegionProps) {
  const ownRegion = useRef<HTMLDivElement>(null);
  const region = regionRef ?? ownRegion;
  const header = useRef<HTMLDivElement>(null);
  const hidden = useHeadroom(mobile, region, header);

  return (
    <>
      {!mobile && controls}
      <div ref={region} className="title-results-region">
        {mobile && (
          <div
            ref={header}
            className="results-region__controls"
            data-hidden={hidden ? '' : undefined}
          >
            {controls}
          </div>
        )}
        {children}
      </div>
    </>
  );
}
