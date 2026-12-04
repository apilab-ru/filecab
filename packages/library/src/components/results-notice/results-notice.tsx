import { Button, Icon } from '@filecab/ui';
import type { ResultsNoticeProps } from './model-results-notice';
import './results-notice.scss';

/** Shows a centered icon, title, text and action in place of the results. */
export function ResultsNotice({ icon, tone, title, text, action, role }: ResultsNoticeProps) {
  return (
    <div className="results-notice" role={role}>
      <span className="results-notice__icon" data-tone={tone}>
        <Icon name={icon} />
      </span>
      <h2 className="results-notice__title">{title}</h2>
      <p className="results-notice__text">{text}</p>
      <Button className="fc-button--primary results-notice__action" onClick={action.onClick}>
        <Icon name={action.icon} />
        {action.label}
      </Button>
    </div>
  );
}
