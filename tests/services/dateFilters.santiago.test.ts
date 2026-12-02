import { CaseService } from "lib/services/case/caseService";
import { ObservationService } from "lib/services/observation/observationService";
import { ReportService } from "lib/services/report/reportService";
import type { LegacyApolloClient } from "lib/services/apolloClient";
import { observationExcelDays } from "components/observation/excelQuery";
import { endOfLocalDay } from "lib/utils";

/**
 * America/Santiago on 4 Apr 2026 falls back at midnight, so 23:30 happens
 * twice. `dateFilters.test.ts` spawns this file with TZ=America/Santiago.
 * Running the suite in that zone executes it directly.
 */
const first2330 = new Date(2026, 3, 4, 23, 30, 0, 0);
const nextMidnight = new Date(2026, 3, 5, 0, 0, 0, 0);
const second2330 = new Date(nextMidnight.getTime() - 30 * 60 * 1000);

const midnightFallback =
  process.env.OHTK_DATE_FILTER_TZ_CHILD === "1" ||
  (first2330.getHours() === 23 &&
    second2330.getHours() === 23 &&
    second2330.getTime() !== first2330.getTime());

function mockClient(data: unknown) {
  const query = jest.fn().mockResolvedValue({ data });
  return {
    query,
    client: { query } as unknown as LegacyApolloClient,
  };
}

(midnightFallback ? describe : describe.skip)(
  "through-date on a midnight DST fall-back",
  () => {
    it("includes the repeated hour and stops before the next local midnight", async () => {
      expect(first2330.getTimezoneOffset()).toBe(180);
      expect(second2330.getTimezoneOffset()).toBe(240);
      expect(second2330.getDate()).toBe(4);
      expect(second2330.getHours()).toBe(23);

      const picked = new Date(2026, 3, 4, 0, 0, 0, 0);
      const bound = endOfLocalDay(picked)!;
      expect(bound.getTime()).toBe(nextMidnight.getTime() - 1);
      expect(bound.getTime()).toBeLessThan(nextMidnight.getTime());
      expect(first2330.getTime()).toBeLessThanOrEqual(bound.getTime());
      expect(second2330.getTime()).toBeLessThanOrEqual(bound.getTime());

      const viaSetHours = new Date(picked.getTime());
      viaSetHours.setHours(23, 59, 59, 999);
      expect(second2330.getTime()).toBeGreaterThan(viaSetHours.getTime());

      const report = mockClient({
        incidentReports: { results: [], totalCount: 0 },
      });
      const caseQuery = mockClient({
        casesQuery: { results: [], totalCount: 0 },
      });
      const observation = mockClient({
        observationSubjects: { results: [], totalCount: 0 },
      });
      await new ReportService(report.client).fetchReports(20, 0, {
        throughDate: picked,
      });
      await new CaseService(caseQuery.client).fetchCases(20, 0, {
        throughDate: picked,
      });
      await new ObservationService(observation.client).fetchObservationSubjects(
        20,
        0,
        { throughDate: picked }
      );
      for (const query of [report.query, caseQuery.query, observation.query]) {
        const sent = query.mock.calls[0][0].variables.throughDate as Date;
        expect(sent.getTime()).toBe(bound.getTime());
        expect(second2330.getTime()).toBeLessThanOrEqual(sent.getTime());
        expect(sent.getTime()).toBeLessThan(nextMidnight.getTime());
      }
      expect(picked.getHours()).toBe(0);
      expect(observationExcelDays(picked, bound)).toEqual({
        fromDay: "2026-04-04",
        toDay: "2026-04-04",
      });
    });
  }
);
