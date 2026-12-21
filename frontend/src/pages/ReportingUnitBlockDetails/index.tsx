import { ArrowLeft } from '@carbon/icons-react';
import {
  Button,
  Column,
  ProgressIndicator,
  ProgressIndicatorSkeleton,
  ProgressStep,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
} from '@carbon/react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FC } from 'react';

import EmptySection from '@/components/core/EmptySection';
import PageNotification from '@/components/core/PageNotification';
import PageTitle from '@/components/core/PageTitle';
import LegacyDataTag from '@/components/core/Tags/LegacyDataTag';
import TagWrapper from '@/components/core/Tags/TagWrapper';
import UnderConstructionTag from '@/components/core/Tags/UnderConstructionTag';
import AreaCalculatorTab, {
  buildAreaCalculatorModel,
} from '@/components/waste/ReportingUnits/AreaCalculatorTab';
import BlockDetailsSkeleton from '@/components/waste/ReportingUnits/BlockDetailsSkeleton';
import BlockDetailsSummary from '@/components/waste/ReportingUnits/BlockDetailsSummary';
import BlockDetailsTab from '@/components/waste/ReportingUnits/BlockDetailsTab';
import {
  useBlockDetailsQuery,
  useDistrictAverageCriteriaCodesQuery,
  useHarvestStatusCodesQuery,
  useMaturityTypeCodesQuery,
  useReportingUnitDetailsQuery,
} from '@/config/react-query/hooks';
import useDelayedFlag from '@/hooks/useDelayedFlag';

import type { CodeDescriptionDto } from '@/types/search.types';

import './index.scss';

/**
 * Event target used to scope the inline error notification rendered by
 * {@link PageNotification} on this page.
 */
const EVENT_TARGET = 'reporting-unit-block-details';

/** Tab labels in rendered order; their count also guards the controlled index. */
const TAB_LABELS = [
  'Block details',
  'Area calculator',
  'Waste volumes',
  'Attachments',
  'Endorsement',
] as const;

/**
 * Keeps the controlled tab selection inside the rendered tab range.
 *
 * A stale index - for example one left over after a refetch changes the tab
 * set - would otherwise leave every tab unselected, so anything outside
 * `[0, tabCount)` falls back to the first tab.
 *
 * @param selectedIndex - Index currently held in state.
 * @param tabCount - Number of rendered tabs.
 * @returns The index to select.
 */
export const resolveSelectedTabIndex = (selectedIndex: number, tabCount: number): number =>
  Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < tabCount
    ? selectedIndex
    : 0;

/**
 * Builds the harvest-method dropdown options for the district average volumes
 * card from the codes already present on the supplied rows, so a supplied
 * method always resolves to its label instead of rendering as an empty
 * "Select one" dropdown. No harvest-method codes endpoint exists yet, and
 * edits made against these options stay local to this page.
 *
 * @param rows - The supplied district average volume rows.
 * @returns Unique harvest-method options derived from the supplied rows.
 */
const buildHarvestMethodOptions = (
  rows: readonly { harvestMethodCode?: string | null }[],
): CodeDescriptionDto[] => {
  const seen = new Set<string>();
  const options: CodeDescriptionDto[] = [];
  for (const row of rows) {
    const code = row.harvestMethodCode?.trim();
    if (code && !seen.has(code)) {
      seen.add(code);
      options.push({ code, description: code });
    }
  }
  return options;
};

/**
 * District Average block details page for a single reporting unit.
 *
 * Route: `/reporting-units/$ruId/$blockId` (issue #1369).
 *
 * Fetches the block through {@link useBlockDetailsQuery} (the authority on
 * block existence) and the reporting unit through
 * {@link useReportingUnitDetailsQuery} (which backs the
 * {@link BlockDetailsSummary} card), then renders the page banner (breadcrumb +
 * focusable `h1`), the summary card, the 3-step progress indicator, the five
 * tabs, and the first-tab submission-details form — its variant is resolved
 * from the reporting-unit grade (plan D3) and its mode from the block's
 * `isLegacy` flag (plan D6). Save/Submit keep their placeholder navigation
 * (plan D5). Only a failed/missing block query renders the not-found state (an
 * inline `role="alert"` notification with Retry/Back actions); a
 * reporting-unit-only failure keeps the block page and swaps the summary card
 * for an inline error. The loading skeleton is deferred by 300 ms via
 * `useDelayedFlag`.
 *
 * @returns The block details page columns, ready for the layout `Grid`.
 */
const ReportingUnitBlockDetailsPage: FC = () => {
  const navigate = useNavigate();
  const params = useParams({ strict: false });
  const ruId = Number(params.ruId);
  const blockId = Number(params.blockId);

  const {
    data,
    isLoading: isRuLoading,
    isFetching: isRuFetching,
    isError: isRuError,
    refetch: refetchRu,
  } = useReportingUnitDetailsQuery(ruId, {
    notificationTarget: EVENT_TARGET,
  });

  const {
    data: blockData,
    isLoading: isBlockLoading,
    isError: isBlockError,
    refetch: refetchBlock,
  } = useBlockDetailsQuery(ruId, blockId, {
    notificationTarget: EVENT_TARGET,
  });

  const { data: harvestStatuses = [] } = useHarvestStatusCodesQuery(
    { reportingUnitId: ruId, blockId },
    { notificationTarget: EVENT_TARGET },
  );
  const { data: maturityOptions = [] } = useMaturityTypeCodesQuery({
    notificationTarget: EVENT_TARGET,
  });
  const { data: districtAverageCriteria = [], isLoading: isCriteriaLoading } =
    useDistrictAverageCriteriaCodesQuery({
      notificationTarget: EVENT_TARGET,
    });

  const isLoading = isRuLoading || isBlockLoading;
  // The block query alone decides whether the page renders its not-found state;
  // a reporting-unit summary failure must not masquerade as a missing block.
  const isBlockMissing = isBlockError || !blockData;
  const isRuSummaryUnavailable = isRuError || !data;
  // Captured before the early returns so the legacy fallback below stays
  // `boolean | undefined` at the type level even once `blockData` is narrowed.
  const blockIsLegacy = blockData?.isLegacy;
  const legacyTagEnabled = data
    ? (blockIsLegacy ?? data.isLegacy ?? !data.grade?.code)
    : (blockIsLegacy ?? false);

  const showSkeleton = useDelayedFlag(isLoading);
  const bannerRef = useRef<HTMLDivElement>(null);
  const [selectedTabIndex, setSelectedTabIndex] = useState(0);
  // A refetch can leave the state index outside the rendered range; the
  // controlled Tabs component would then select nothing.
  const activeTabIndex = resolveSelectedTabIndex(selectedTabIndex, TAB_LABELS.length);

  // Local, non-persisted harvest-method edits for the district average volumes
  // card: the card receives matching options plus this handler so supplied
  // methods render as their label instead of an empty dropdown. Totals are
  // preserved exactly as supplied — no recalculation, no persistence. The edits
  // are keyed by block so navigating to another block derives an empty map
  // without a reset effect.
  const blockKey = `${ruId}:${blockId}`;
  const [volumeHarvestEdits, setVolumeHarvestEdits] = useState<{
    blockKey: string;
    byIndex: Record<number, string>;
  }>({ blockKey: '', byIndex: {} });
  const activeVolumeHarvestEdits =
    volumeHarvestEdits.blockKey === blockKey ? volumeHarvestEdits.byIndex : {};

  // Move focus to the h1 once the page has real content (after data resolves).
  useEffect(() => {
    if (isLoading || !data || !blockData) {
      return;
    }

    const heading = bannerRef.current?.querySelector('h1');
    if (!heading) {
      return;
    }

    heading.setAttribute('tabindex', '-1');
    heading.focus();
  }, [data, blockData, isLoading]);

  // Keep a single notification subscriber mounted across every branch. The RU
  // query can fail while the block query is still loading; if the notification
  // unmounts in that window, its event is dispatched before any subscriber
  // exists and the alert never appears once the page finishes loading.
  const notification = (
    <Column lg={16} md={8} sm={4} className="notification-column">
      <PageNotification eventTarget={EVENT_TARGET} />
    </Column>
  );

  if (isLoading) {
    return (
      <>
        {showSkeleton ? <BlockDetailsSkeleton /> : null}
        {notification}
      </>
    );
  }

  if (isBlockMissing) {
    return (
      <>
        <Column lg={16} md={8} sm={4} className="rublock-column__banner">
          <PageTitle
            title="Reporting Unit Block not found"
            subtitle="Required data is missing or an error occurred while loading."
          />
        </Column>
        {notification}
        <Column
          lg={16}
          md={8}
          sm={4}
          className="rublock-column__actions"
          data-testid="rublock-actions"
        >
          <Button
            kind="primary"
            onClick={() => {
              void refetchRu();
              void refetchBlock();
            }}
            data-testid="rublock-retry"
          >
            Retry
          </Button>
          <Button
            kind="secondary"
            onClick={() =>
              void navigate({ to: '/reporting-units/$ruId', params: { ruId: String(ruId) } })
            }
            renderIcon={ArrowLeft}
          >
            Back
          </Button>
        </Column>
      </>
    );
  }

  return (
    <>
      <Column
        lg={16}
        md={8}
        sm={4}
        className="rublock-column__banner"
        data-testid="rublock-banner"
        ref={bannerRef}
      >
        <TagWrapper position="right" tag={<UnderConstructionTag type="page" />}>
          <TagWrapper
            position="right"
            // Block API's `isLegacy` wins once available; the RU grade
            // heuristic covers the rollout window (units without a grade are
            // legacy-only today).
            enabled={legacyTagEnabled}
            tag={
              <LegacyDataTag
                url={`/waste101ReportUnitDetailsAction.do?dataBean.p_reporting_unit_id=${ruId}`}
              />
            }
          >
            <PageTitle
              title={`Block ID ${blockId}`}
              subtitle="View block details"
              breadCrumbs={[
                { name: `Reporting unit ${ruId}`, path: `/reporting-units/${ruId}` },
                {
                  name: `Block ${blockId}` /* TODO: this id should be the block number, not the PK of the block */,
                  path: `/reporting-units/${ruId}/${blockId}`,
                },
              ]}
            />
          </TagWrapper>
        </TagWrapper>
      </Column>
      {notification}
      <Column lg={16} md={8} sm={4} className="rublock-column__progress">
        <h2 className="rublock-column__progress-title">Submission progress</h2>
        {/* `isLoading` is always false past the early return above, so the
            progress section keys off the active fetch/refetch state instead. */}
        {isRuFetching && <ProgressIndicatorSkeleton />}
        {!isRuFetching && (
          <ProgressIndicator currentIndex={0}>
            <ProgressStep
              current
              label="Step 1"
              description="Enter details and submit"
              secondaryLabel="Enter details and submit"
            />
            <ProgressStep
              label="Step 2"
              description="Ministry review"
              secondaryLabel="Ministry review"
            />
            <ProgressStep label="Step 3" description="Decision" secondaryLabel="Decision" />
          </ProgressIndicator>
        )}
      </Column>
      <Column lg={16} md={8} sm={4} className="rublock-column__summary">
        {data && !isRuSummaryUnavailable ? (
          <BlockDetailsSummary data={data} blockDetails={blockData} />
        ) : (
          <EmptySection
            className="initial-empty-section"
            title="Reporting unit summary unavailable"
            description="The reporting unit details could not be loaded. The block details above are unaffected."
          />
        )}
      </Column>
      <Column lg={16} md={8} sm={4} className="rublock-column__content">
        <Tabs
          selectedIndex={activeTabIndex}
          onChange={({ selectedIndex }: { selectedIndex: number }) =>
            setSelectedTabIndex(selectedIndex)
          }
        >
          <TabList aria-label="Block details sections" contained size="lg">
            {TAB_LABELS.map((label) => (
              <Tab key={label}>{label}</Tab>
            ))}
          </TabList>
          <TabPanels>
            <TabPanel>
              <BlockDetailsTab
                key={blockKey}
                grade={data?.grade}
                mode={blockData.isLegacy ? 'read-only' : 'form'}
                initialValues={{
                  primaryLoggingCompleteDate: blockData.plcDate ?? '',
                  secondaryTimberMarks: (blockData.secondaryTimberMarks ?? []).map(
                    (mark) => mark.mark ?? mark.timberMark ?? '',
                  ),
                  roadPermitTimberMarks: (blockData.roadPermitTimberMarks ?? []).map(
                    (mark) => mark.mark ?? mark.timberMark ?? '',
                  ),
                }}
                harvestStatuses={harvestStatuses}
                becZones={[]}
                becSubzoneVariants={[]}
                maturityOptions={maturityOptions}
                districtAverageCriteria={districtAverageCriteria}
                districtAverageCriteriaLoading={isCriteriaLoading}
                wasteAssessmentArea={
                  blockData.wasteAssessmentAreaSummary
                    ? {
                        primary: blockData.wasteAssessmentAreaSummary.primary ?? null,
                        secondary: blockData.wasteAssessmentAreaSummary.secondary ?? [],
                        totalNetWasteAreaHa:
                          blockData.wasteAssessmentAreaSummary.totalNetWasteAreaHa ?? null,
                      }
                    : undefined
                }
                districtAverageVolumes={
                  blockData.districtAverageVolumesSummary
                    ? {
                        rows: (blockData.districtAverageVolumesSummary.rows ?? []).map(
                          (row, index) =>
                            activeVolumeHarvestEdits[index] !== undefined
                              ? { ...row, harvestMethodCode: activeVolumeHarvestEdits[index] }
                              : row,
                        ),
                        totals: blockData.districtAverageVolumesSummary.totals ?? undefined,
                        harvestMethodOptions: buildHarvestMethodOptions(
                          blockData.districtAverageVolumesSummary.rows ?? [],
                        ),
                        onHarvestMethodChange: (index, code) =>
                          setVolumeHarvestEdits((previous) => ({
                            blockKey,
                            byIndex: {
                              ...(previous.blockKey === blockKey ? previous.byIndex : {}),
                              [index]: code,
                            },
                          })),
                      }
                    : undefined
                }
                onNavigateTab={setSelectedTabIndex}
              />
            </TabPanel>
            <TabPanel>
              <AreaCalculatorTab key={blockKey} model={buildAreaCalculatorModel(blockData)} />
            </TabPanel>
            <TabPanel>Waste volumes content</TabPanel>
            <TabPanel>Attachments content</TabPanel>
            <TabPanel>Endorsement content</TabPanel>
          </TabPanels>
        </Tabs>
      </Column>
      <Column
        lg={16}
        md={8}
        sm={4}
        className="rublock-column__actions"
        data-testid="rublock-actions"
      >
        <Button
          kind="tertiary"
          onClick={() =>
            void navigate({ to: '/reporting-units/$ruId', params: { ruId: String(ruId) } })
          }
        >
          Save
        </Button>
        <Button
          kind="primary"
          onClick={() =>
            void navigate({ to: '/reporting-units/$ruId', params: { ruId: String(ruId) } })
          }
        >
          Submit
        </Button>
      </Column>
    </>
  );
};

export default ReportingUnitBlockDetailsPage;
