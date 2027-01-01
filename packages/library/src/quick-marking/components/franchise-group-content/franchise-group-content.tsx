import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { MarkMemberSection, memberSection } from '../../session/franchise-members';
import { FranchiseDescription } from '../franchise-description/franchise-description';
import { FranchiseGroupHeader } from '../franchise-group-header/franchise-group-header';
import type { FranchiseGroupContentProps } from '../../models/franchise-group-content-props';
import { FranchiseMemberDetails } from '../franchise-member-details/franchise-member-details';
import { FranchiseMemberSection } from '../franchise-member-section/franchise-member-section';
import './franchise-group-content.scss';

/** Holds the open sections and the nested member details of the group panel. */
export function FranchiseGroupContent({
  title,
  snapshot,
  members,
  seriesCount,
  bulkSeriesCount,
  onSeenAll,
  onNotSeenAll,
  onClose,
  ...actions
}: FranchiseGroupContentProps) {
  const { t } = useTranslation();
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [returnedId, setReturnedId] = useState<string | null>(null);
  // Films and specials start collapsed.
  const [expanded, setExpanded] = useState({
    [MarkMemberSection.Series]: true,
    [MarkMemberSection.Films]: false,
    [MarkMemberSection.Specials]: false,
  });
  const details = members.find((member) => member.catalogId === detailsId);

  if (details) {
    return (
      <div className="franchise-group-content__scroll">
        <FranchiseMemberDetails
          member={details}
          onBack={() => {
            setReturnedId(details.catalogId);
            setDetailsId(null);
          }}
          {...actions}
        />
      </div>
    );
  }

  return (
    <>
      <div className="franchise-group-content__scroll">
        <FranchiseGroupHeader
          title={title}
          snapshot={snapshot}
          seriesCount={seriesCount}
          titleCount={members.length}
          onClose={onClose}
        />
        {snapshot && <FranchiseDescription snapshot={snapshot} />}
        {seriesCount.total > 0 && (
          <div className="franchise-group-content__bulk">
            <Button
              className="franchise-group-content__bulk-button"
              disabled={bulkSeriesCount === 0}
              onClick={onSeenAll}
            >
              <Icon name={IconName.Check} />
              {t('quickMarkingGroupSeenAll')}
            </Button>
            <Button
              className="franchise-group-content__bulk-button"
              disabled={bulkSeriesCount === 0}
              onClick={onNotSeenAll}
            >
              <Icon name={IconName.Close} />
              {t('quickMarkingGroupNotSeenAll')}
            </Button>
          </div>
        )}
        {Object.values(MarkMemberSection).map((section) => {
          const grouped = members.filter(
            (member) => memberSection(member.snapshot ?? undefined) === section,
          );

          if (!grouped.length) return null;

          return (
            <FranchiseMemberSection
              key={section}
              section={section}
              members={grouped}
              expanded={expanded[section]}
              onExpandedChange={(next) => {
                // A row that mounts again must not take the focus from the heading.
                setReturnedId(null);
                setExpanded({ ...expanded, [section]: next });
              }}
              focusedId={returnedId}
              onOpen={setDetailsId}
              {...actions}
            />
          );
        })}
      </div>
      <div className="franchise-group-content__footer">
        <Button className="fc-button--primary franchise-group-content__done" onClick={onClose}>
          {t('quickMarkingGroupDone')}
        </Button>
      </div>
    </>
  );
}
