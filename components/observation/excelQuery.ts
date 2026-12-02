import { toLocalIsoDate } from "lib/utils";

/**
 * Calendar days for the observation Excel export.
 * `fromDay` and `toDay` are inclusive YYYY-MM-DD dates in the browser's
 * local calendar. ohtk-api applies them as midnight bounds in
 * REPORTING_TIME_ZONE. The form also sends the legacy fields for older
 * API versions. The reporting-window parser prefers the calendar days.
 */
export function observationExcelDays(
  fromDate?: Date | null,
  throughDate?: Date | null
) {
  return {
    fromDay: toLocalIsoDate(fromDate) || "",
    toDay: toLocalIsoDate(throughDate) || "",
  };
}
