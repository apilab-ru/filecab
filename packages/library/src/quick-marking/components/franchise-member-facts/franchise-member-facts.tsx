import { useTranslation } from 'react-i18next';
import { MARK_FORMAT_LABEL_KEYS } from '../../models/mark-labels';
import {
  FRANCHISE_MEMBER_FORMATS,
  type FranchiseMemberFactsProps,
} from './model-franchise-member-facts';
import './franchise-member-facts.scss';

/** Shows the format, the episode count and the year of a member. */
export function FranchiseMemberFacts({ member }: FranchiseMemberFactsProps) {
  const { t } = useTranslation();
  const format = member.snapshot?.format;
  const formatKey =
    format && FRANCHISE_MEMBER_FORMATS.has(format) ? MARK_FORMAT_LABEL_KEYS[format] : null;
  const episodes = member.snapshot?.episodeCount ?? null;
  const facts = [
    formatKey && t(formatKey),
    episodes === null ? null : t('quickMarkingGroupEpisodes', { number: episodes }),
    member.year,
  ].filter((fact) => fact !== null && fact !== undefined);

  return <span className="franchise-member-facts">{facts.join(' · ')}</span>;
}
