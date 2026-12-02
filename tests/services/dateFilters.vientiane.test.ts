import { CaseService } from "lib/services/case/caseService";
import { ClusterService } from "lib/services/cluster/clusterService";
import { ObservationService } from "lib/services/observation/observationService";
import { ReportService } from "lib/services/report/reportService";
import type { LegacyApolloClient } from "lib/services/apolloClient";
import { observationExcelDays } from "components/observation/excelQuery";
import { endOfLocalDay, toLocalIsoDate } from "lib/utils";

/**
 * Runs only when the process timezone is Asia/Vientiane (UTC+7, no DST),
 * which is where local midnight falls on the previous UTC date.
 * `dateFilters.test.ts` spawns this file with TZ=Asia/Vientiane. Running
 * the whole suite under that TZ executes it directly.
 */
const vientiane =
  process.env.OHTK_DATE_FILTER_TZ_CHILD === "1" ||
  new Date(2026, 10, 1).getTimezoneOffset() === -420;

function mockClient(data: unknown) {
  const query = jest.fn().mockResolvedValue({ data });
  return {
    query,
    client: { query } as unknown as LegacyApolloClient,
  };
}

(vientiane ? describe : describe.skip)("date filters in Asia/Vientiane", () => {
  const from = new Date(2026, 10, 1);
  const through = new Date(2026, 10, 30);

  it("sees local midnight on the previous UTC date", () => {
    expect(from.getTimezoneOffset()).toBe(-420);
    expect(from.toISOString()).toBe("2026-10-31T17:00:00.000Z");
    expect(through.toISOString()).toBe("2026-11-29T17:00:00.000Z");
    expect(from.toISOString().slice(0, 10)).toBe("2026-10-31");
    expect(through.toISOString().slice(0, 10)).toBe("2026-11-29");
  });

  it("sends the picked cluster dates, not the UTC date of local midnight", async () => {
    const { query, client } = mockClient({
      clusterResults: { results: [], totalCount: 0 },
    });
    await new ClusterService(client).fetchClusters(20, 0, {
      fromDate: from,
      throughDate: through,
    });
    expect(query.mock.calls[0][0].variables).toMatchObject({
      fromDate: "2026-11-01",
      throughDate: "2026-11-30",
    });
    expect(toLocalIsoDate(from)).toBe("2026-11-01");
    expect(toLocalIsoDate(through)).toBe("2026-11-30");
    expect(from.toISOString().slice(0, 10)).not.toBe("2026-11-01");
  });

  it("includes 30 Nov local time in report, case, and observation bounds", async () => {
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
      fromDate: from,
      throughDate: through,
    });
    await new CaseService(caseQuery.client).fetchCases(20, 0, {
      fromDate: from,
      throughDate: through,
    });
    await new ObservationService(observation.client).fetchObservationSubjects(
      20,
      0,
      { fromDate: from, throughDate: through }
    );

    const expectedThrough = "2026-11-30T16:59:59.999Z";
    for (const query of [report.query, caseQuery.query, observation.query]) {
      const sent = query.mock.calls[0][0].variables.throughDate as Date;
      expect(sent.toISOString()).toBe(expectedThrough);
      expect(sent.toISOString()).not.toBe(through.toISOString());
      expect(query.mock.calls[0][0].variables.fromDate.toISOString()).toBe(
        "2026-10-31T17:00:00.000Z"
      );
    }

    expect(endOfLocalDay(through)!.toISOString()).toBe(expectedThrough);
    expect(observationExcelDays(from, through)).toEqual({
      fromDay: "2026-11-01",
      toDay: "2026-11-30",
    });
    expect(from.toISOString().slice(0, 10)).toBe("2026-10-31");
    expect(through.toISOString().slice(0, 10)).toBe("2026-11-29");
    const duringPickedDay = new Date("2026-11-30T10:00:00.000Z");
    expect(duringPickedDay.getTime()).toBeLessThanOrEqual(
      new Date(expectedThrough).getTime()
    );
    expect(new Date(through.toISOString()).getTime()).toBeLessThan(
      duringPickedDay.getTime()
    );
  });
});
