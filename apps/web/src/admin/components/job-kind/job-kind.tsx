import './job-kind.scss';

import { useTranslation } from '@filecab/library';
import { KIND_LABELS, PHASE_LABELS } from '../job-card/model-job-card';
import type { JobKindProps } from './model-job-kind';

/** Shows what an import job does, for example "Daily update · changes". */
export function JobKind({ kind, phase }: JobKindProps) {
  const { t } = useTranslation();
  const text = [t(KIND_LABELS[kind]), phase && t(PHASE_LABELS[phase])].filter(Boolean).join(' · ');

  return <p className="job-kind">{text}</p>;
}
