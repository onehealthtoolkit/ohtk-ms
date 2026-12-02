import { spawnSync } from "child_process";
import path from "path";
import { CaseService } from "lib/services/case/caseService";
import { ClusterService } from "lib/services/cluster/clusterService";
import { ObservationService } from "lib/services/observation/observationService";
import { ReportService } from "lib/services/report/reportService";
import type { LegacyApolloClient } from "lib/services/apolloClient";
import { observationExcelDays } from "components/observation/excelQuery";
import { endOfLocalDay, toLocalIsoDate } from "lib/utils";

function mockClient(data: unknown) {
  const query = jest.fn().mockResolvedValue({ data });
  return {
    query,
    client: { query } as unknown as LegacyApolloClient,
  };
}

function variablesOf(query: jest.Mock) {
  return query.mock.calls[0][0].variables;
}

const localMidnight = (year: number, monthIndex: number, day: number) =>
  new Date(year, monthIndex, day, 0, 0, 0, 0);

function nextLocalMidnight(picked: Date) {
  return new Date(
    picked.getFullYear(),
    picked.getMonth(),
    picked.getDate() + 1,
    0,
    0,
    0,
    0
  );
}

function expectEndOfPickedDay(sent: Date, picked: Date) {
  const nextMidnight = nextLocalMidnight(picked);
  expect(sent).not.toBe(picked);
  expect(sent.getTime()).toBe(nextMidnight.getTime() - 1);
  expect(sent.getTime()).toBeLessThan(nextMidnight.getTime());
  expect(sent.getFullYear()).toBe(picked.getFullYear());
  expect(sent.getMonth()).toBe(picked.getMonth());
  expect(sent.getDate()).toBe(picked.getDate());
  const noon = new Date(
    picked.getFullYear(),
    picked.getMonth(),
    picked.getDate(),
    12,
    0,
    0,
    0
  );
  expect(picked.getTime()).toBeLessThan(sent.getTime());
  expect(noon.getTime()).toBeLessThanOrEqual(sent.getTime());
}

describe("local-day date filters", () => {
  it("formats the local calendar day rather than the UTC day", () => {
    const picked = localMidnight(2026, 10, 1);
    expect(toLocalIsoDate(picked)).toBe("2026-11-01");
    expect(toLocalIsoDate(localMidnight(2026, 10, 30))).toBe("2026-11-30");
    expect(toLocalIsoDate(undefined)).toBeUndefined();
    expect(toLocalIsoDate(null)).toBeUndefined();
  });

  it("extends a picked day through local end of day without mutating it", () => {
    const picked = localMidnight(2026, 10, 30);
    const original = picked.getTime();
    const end = endOfLocalDay(picked);
    expect(end).toBeDefined();
    expect(picked.getTime()).toBe(original);
    expectEndOfPickedDay(end!, picked);
    expect(end!.getTime()).toBe(nextLocalMidnight(picked).getTime() - 1);

    const afternoon = new Date(2026, 10, 30, 15, 30, 0, 0);
    expect(endOfLocalDay(afternoon)!.getHours()).toBe(23);
    expect(afternoon.getHours()).toBe(15);

    const again = endOfLocalDay(end);
    expect(again!.getTime()).toBe(end!.getTime());
    expect(endOfLocalDay(undefined)).toBeUndefined();
    expect(endOfLocalDay(null)).toBeUndefined();
  });

  it("sends cluster from/through as the picked local dates", async () => {
    const { query, client } = mockClient({
      clusterResults: { results: [], totalCount: 0 },
    });
    const from = localMidnight(2026, 10, 1);
    const through = localMidnight(2026, 10, 30);
    const fromTime = from.getTime();
    const throughTime = through.getTime();

    await new ClusterService(client).fetchClusters(20, 0, {
      fromDate: from,
      throughDate: through,
    });

    const variables = variablesOf(query);
    expect(variables.fromDate).toBe("2026-11-01");
    expect(variables.throughDate).toBe("2026-11-30");
    expect(variables.fromDate).toBe(toLocalIsoDate(from));
    expect(variables.throughDate).toBe(toLocalIsoDate(through));
    expect(from.getTime()).toBe(fromTime);
    expect(through.getTime()).toBe(throughTime);
  });

  it("leaves cluster dates unset when the picker is empty", async () => {
    const { query, client } = mockClient({
      clusterResults: { results: [], totalCount: 0 },
    });
    await new ClusterService(client).fetchClusters(20, 0, {});
    expect(variablesOf(query).fromDate).toBeUndefined();
    expect(variablesOf(query).throughDate).toBeUndefined();
  });

  it("includes the report through-day and keeps incident dates as local dates", async () => {
    const { query, client } = mockClient({
      incidentReports: { results: [], totalCount: 0 },
    });
    const from = localMidnight(2026, 10, 1);
    const through = localMidnight(2026, 10, 30);
    const incidentThrough = localMidnight(2026, 10, 30);
    const throughTime = through.getTime();

    await new ReportService(client).fetchReports(20, 0, {
      fromDate: from,
      throughDate: through,
      incidentFromDate: localMidnight(2026, 10, 1),
      incidentThroughDate: incidentThrough,
    });

    const variables = variablesOf(query);
    expect(variables.fromDate).toBe(from);
    expectEndOfPickedDay(variables.throughDate, through);
    expect(through.getTime()).toBe(throughTime);
    expect(variables.incidentFromDate).toBe("2026-11-01");
    expect(variables.incidentThroughDate).toBe("2026-11-30");
  });

  it("includes the boundary-report through-day", async () => {
    const { query, client } = mockClient({
      boundaryConnectedIncidentReports: { results: [], totalCount: 0 },
    });
    const through = localMidnight(2026, 10, 30);
    await new ReportService(client).fetchBoundaryConnectedReports(20, 0, {
      throughDate: through,
    });
    expectEndOfPickedDay(variablesOf(query).throughDate, through);
    expect(through.getHours()).toBe(0);
  });

  it("includes the case through-day", async () => {
    const { query, client } = mockClient({
      casesQuery: { results: [], totalCount: 0 },
    });
    const from = localMidnight(2026, 10, 1);
    const through = localMidnight(2026, 10, 30);
    await new CaseService(client).fetchCases(20, 0, {
      fromDate: from,
      throughDate: through,
    });
    const variables = variablesOf(query);
    expect(variables.fromDate).toBe(from);
    expectEndOfPickedDay(variables.throughDate, through);
    expect(through.getHours()).toBe(0);
  });

  it("includes the observation through-day and the excel export instant", async () => {
    const { query, client } = mockClient({
      observationSubjects: { results: [], totalCount: 0 },
    });
    const from = localMidnight(2026, 10, 1);
    const through = localMidnight(2026, 10, 30);
    await new ObservationService(client).fetchObservationSubjects(20, 0, {
      fromDate: from,
      throughDate: through,
    });
    const variables = variablesOf(query);
    expect(variables.fromDate).toBe(from);
    expectEndOfPickedDay(variables.throughDate, through);
    expect(through.getHours()).toBe(0);

    expect(observationExcelDays(from, through)).toEqual({
      fromDay: "2026-11-01",
      toDay: "2026-11-30",
    });
    expect(observationExcelDays(undefined, undefined)).toEqual({
      fromDay: "",
      toDay: "",
    });
    expect(observationExcelDays(from, variables.throughDate)).toEqual({
      fromDay: "2026-11-01",
      toDay: "2026-11-30",
    });
  });

  it("checks the UTC+7 shift in an Asia/Vientiane process", () => {
    if (localMidnight(2026, 10, 1).getTimezoneOffset() === -420) {
      return;
    }
    const result = spawnSync(
      path.join(process.cwd(), "node_modules", ".bin", "jest"),
      [
        "tests/services/dateFilters.vientiane.test.ts",
        "--watchAll=false",
        "--ci",
        "--runInBand",
      ],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024,
        env: {
          ...process.env,
          TZ: "Asia/Vientiane",
          OHTK_DATE_FILTER_TZ_CHILD: "1",
        },
      }
    );
    const output = `${result.stdout}\n${result.stderr}`.replace(
      /\u001b\[[0-9;]*m/g,
      ""
    );
    if (result.status !== 0) {
      throw new Error(
        `TZ=Asia/Vientiane jest exited ${result.status}\n${output}`
      );
    }
    expect(output).toContain("3 passed, 3 total");
    expect(output).not.toContain("skipped");
  }, 180000);

  it("checks a midnight fall-back in an America/Santiago process", () => {
    const probe = new Date(2026, 3, 4, 23, 30, 0, 0);
    const repeated = new Date(
      new Date(2026, 3, 5, 0, 0, 0, 0).getTime() - 30 * 60 * 1000
    );
    if (
      probe.getHours() === 23 &&
      repeated.getHours() === 23 &&
      repeated.getTime() !== probe.getTime()
    ) {
      return;
    }
    const result = spawnSync(
      path.join(process.cwd(), "node_modules", ".bin", "jest"),
      [
        "tests/services/dateFilters.santiago.test.ts",
        "--watchAll=false",
        "--ci",
        "--runInBand",
      ],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024,
        env: {
          ...process.env,
          TZ: "America/Santiago",
          OHTK_DATE_FILTER_TZ_CHILD: "1",
        },
      }
    );
    const output = `${result.stdout}\n${result.stderr}`.replace(
      /\u001b\[[0-9;]*m/g,
      ""
    );
    if (result.status !== 0) {
      throw new Error(
        `TZ=America/Santiago jest exited ${result.status}\n${output}`
      );
    }
    expect(output).toContain("1 passed, 1 total");
    expect(output).not.toContain("skipped");
  }, 180000);
});
