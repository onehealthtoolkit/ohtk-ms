import { toLocalIsoDate } from "lib/utils";

/**
 * Calendar days for the observation Excel export.
 * `fromDay` and `toDay` are inclusive YYYY-MM-DD dates in the browser's
 * local calendar. ohtk-api applies them as midnight bounds in
 * REPORTING_TIME_ZONE. Legacy fromDate/toDate/timezoneOffset are not sent:
 * the API uses those only when the day params are absent, and that instant
 * path is what shifted a UTC+7 window onto the next morning.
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
