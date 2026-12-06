import {expect, test} from "vitest";
import {
  datetimeLocalStringToMs,
  humanizeMs,
  msToDatetimeLocalString,
  toW3CDatetime,
} from "@/shared/TimeUtils";

test('datetimeStringToMs', () => {
  const dtStr = '2022-10-31T18:49';
  const dtMs = 1667242140000;
  expect(datetimeLocalStringToMs(dtStr)).toBe(dtMs);
  expect(msToDatetimeLocalString(dtMs)).toBe(dtStr);
});

test('humanizeMs', () => {
  const ms = 1676508181000;
  // XXX: we don't know the timezone of the CI server.
  // const noTimezoneStr = 'Wed Feb 15 2023';
  expect(humanizeMs(ms).indexOf('2023') !== -1).toBe(true);

  const timezone = 'Europe/Paris';
  const timezoneStr = 'Thu Feb 16 2023';
  expect(humanizeMs(ms, timezone)).toBe(timezoneStr);
});

test('toW3CDatetime normalizes sitemap timestamps', () => {
  // SQLite's CURRENT_TIMESTAMP is UTC but Date.parse() reads it as local time.
  expect(toW3CDatetime('2026-08-14 08:32:21')).toBe('2026-08-14T08:32:21.000Z');
  expect(toW3CDatetime('2026-08-14 08:32:21.123')).toBe(
    '2026-08-14T08:32:21.123Z',
  );
  expect(toW3CDatetime('2026-12-04T11:08:23.595Z')).toBe(
    '2026-12-04T11:08:23.595Z',
  );
  expect(toW3CDatetime('2026-08-14T08:32:21+05:30')).toBe(
    '2026-08-14T03:02:21.000Z',
  );
  expect(toW3CDatetime('')).toBeNull();
  expect(toW3CDatetime('not a date')).toBeNull();
  expect(toW3CDatetime(null)).toBeNull();
  expect(toW3CDatetime(undefined)).toBeNull();
});
