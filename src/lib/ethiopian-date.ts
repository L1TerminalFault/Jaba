import {
  toEthiopian,
  toGregorian,
  isEthiopianLeapYear,
} from "ethiopian-calendar-new";

export const ETHIOPIAN_MONTHS = [
  { id: 1, en: "Meskerem", am: "መስከረም" },
  { id: 2, en: "Tikimt", am: "ጥቅምት" },
  { id: 3, en: "Hidar", am: "ኅዳር" },
  { id: 4, en: "Tahsas", am: "ታኅሣሥ" },
  { id: 5, en: "Tir", am: "ጥር" },
  { id: 6, en: "Yakatit", am: "የካቲት" },
  { id: 7, en: "Magabit", am: "መጋቢት" },
  { id: 8, en: "Miyazya", am: "ሚያዝያ" },
  { id: 9, en: "Ginbot", am: "ግንቦት" },
  { id: 10, en: "Sene", am: "ሰኔ" },
  { id: 11, en: "Hamle", am: "ሐምሌ" },
  { id: 12, en: "Nehase", am: "ነሐሴ" },
  { id: 13, en: "Pagume", am: "ጳጉሜ" },
];

export interface EthiopianDateResult {
  year: number;
  month: number;
  day: number;
  monthNameEn: string;
  monthNameAm: string;
  formattedEn: string;
  formattedAm: string;
  timeStr: string;
}

function parseGregorianInput(inputDate?: Date | string): Date {
  if (!inputDate) return new Date();
  if (typeof inputDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(inputDate)) {
    const [y, m, d] = inputDate.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const d = new Date(inputDate);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export function getEthiopianMonthName(month: number, useAmharic = false): string {
  const info = ETHIOPIAN_MONTHS[month - 1];
  if (!info) return useAmharic ? `ወር ${month}` : `Month ${month}`;
  return useAmharic ? info.am : info.en;
}

export function getEthiopianMonthDays(ethYear: number, ethMonth: number): number {
  if (ethMonth === 13) {
    return isEthiopianLeapYear(ethYear) ? 6 : 5;
  }
  return 30;
}

/**
 * Converts a Gregorian date or ISO/YYYY-MM-DD string into an Ethiopian calendar date.
 */
export function getEthiopianDate(inputDate?: Date | string): EthiopianDateResult {
  const validDate = parseGregorianInput(inputDate);

  const gYear = validDate.getFullYear();
  const gMonth = validDate.getMonth() + 1;
  const gDay = validDate.getDate();

  const eth = toEthiopian(gYear, gMonth, gDay);
  const monthInfo = ETHIOPIAN_MONTHS[eth.month - 1] || {
    en: `Month ${eth.month}`,
    am: `ወር ${eth.month}`,
  };

  const hours = validDate.getHours().toString().padStart(2, "0");
  const minutes = validDate.getMinutes().toString().padStart(2, "0");
  const timeStr = `${hours}:${minutes}`;

  return {
    year: eth.year,
    month: eth.month,
    day: eth.day,
    monthNameEn: monthInfo.en,
    monthNameAm: monthInfo.am,
    formattedEn: `${monthInfo.en} ${eth.day}, ${eth.year}`,
    formattedAm: `${monthInfo.am} ${eth.day} ቀን ${eth.year} ዓ.ም`,
    timeStr,
  };
}

/**
 * Returns formatted string representation for cards, titles, and headers.
 */
export function formatEthiopianDateString(
  inputDate?: Date | string,
  includeTime = false,
  useAmharic = false
): string {
  const eth = getEthiopianDate(inputDate);
  const base = useAmharic ? eth.formattedAm : eth.formattedEn;
  return includeTime ? `${base} - ${eth.timeStr}` : base;
}

/**
 * Formats a YYYY-MM-DD or Date into a short Ethiopian label (e.g. "Tahsas 3").
 */
export function formatEthiopianShortDate(inputDate?: Date | string): string {
  const eth = getEthiopianDate(inputDate);
  return `${eth.monthNameEn.slice(0, 3)} ${eth.day}`;
}

/**
 * Converts an Ethiopian date (year, month, day) to a Gregorian YYYY-MM-DD string.
 */
export function ethiopianToGregorianDateString(
  ethYear: number,
  ethMonth: number,
  ethDay: number
): string {
  const maxDay = getEthiopianMonthDays(ethYear, ethMonth);
  const safeDay = Math.min(Math.max(1, ethDay), maxDay);
  const g = toGregorian(ethYear, ethMonth, safeDay);
  return `${g.year}-${String(g.month).padStart(2, "0")}-${String(g.day).padStart(2, "0")}`;
}

/**
 * Returns the Gregorian start (00:00:00.000) of the current Ethiopian month.
 */
export function getCurrentEthiopianMonthStart(refDate: Date = new Date()): Date {
  const eth = toEthiopian(
    refDate.getFullYear(),
    refDate.getMonth() + 1,
    refDate.getDate()
  );
  const gStart = toGregorian(eth.year, eth.month, 1);
  return new Date(gStart.year, gStart.month - 1, gStart.day, 0, 0, 0, 0);
}

/**
 * Returns the Ethiopian year/month and exact Gregorian Date range for the previous Ethiopian month.
 */
export function getPreviousEthiopianMonthRange(refDate: Date = new Date()): {
  year: number;
  month: number;
  monthNameEn: string;
  monthNameAm: string;
  startDate: Date;
  endDate: Date;
} {
  const eth = toEthiopian(
    refDate.getFullYear(),
    refDate.getMonth() + 1,
    refDate.getDate()
  );
  const targetYear = eth.month > 1 ? eth.year : eth.year - 1;
  const targetMonth = eth.month > 1 ? eth.month - 1 : 13;
  const lastDay = getEthiopianMonthDays(targetYear, targetMonth);

  const gStart = toGregorian(targetYear, targetMonth, 1);
  const gEnd = toGregorian(targetYear, targetMonth, lastDay);

  const startDate = new Date(
    gStart.year,
    gStart.month - 1,
    gStart.day,
    0,
    0,
    0,
    0
  );
  const endDate = new Date(
    gEnd.year,
    gEnd.month - 1,
    gEnd.day,
    23,
    59,
    59,
    999
  );

  return {
    year: targetYear,
    month: targetMonth,
    monthNameEn: getEthiopianMonthName(targetMonth, false),
    monthNameAm: getEthiopianMonthName(targetMonth, true),
    startDate,
    endDate,
  };
}
