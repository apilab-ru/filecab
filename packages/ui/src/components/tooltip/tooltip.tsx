import { useId, useState } from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import type { TooltipProps } from './model-tooltip';
import './tooltip.scss';

/** Shows a description when its trigger is hovered or focused. */
export function Tooltip({ trigger, children }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <BaseTooltip.Root open={open} onOpenChange={setOpen}>
      <BaseTooltip.Trigger render={trigger} aria-describedby={open ? id : undefined} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner className="fc-tooltip__positioner" align="start" sideOffset={6}>
          <BaseTooltip.Popup id={id} role="tooltip" className="fc-tooltip__popup">
            {children}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
