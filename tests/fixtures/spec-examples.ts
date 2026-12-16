/**
 * The comprehensive examples from the original specification (§26), plus the
 * punctuation/number/URL/technical cases called out as mandatory test inputs
 * (§5, §6, §7, §14). Kept as reusable fixtures so the scenario tests and any
 * future integration/browser tests share one source of truth.
 *
 * `expected` is the base direction BiDiFix should detect for the text on its
 * own: "rtl"/"ltr" when decided, or "neutral" when there is no strong
 * directional signal (e.g. a bare number or IP), which the engine leaves alone.
 */
export type ExpectedDirection = "rtl" | "ltr" | "neutral";

export interface TextFixture {
  id: string;
  text: string;
  expected: ExpectedDirection;
  note: string;
}

/** §26 — combined-paragraph examples (the prose ones; code/list/table below). */
export const SPEC_PARAGRAPHS: TextFixture[] = [
  {
    id: "ex1",
    text: "API برای ارسال درخواست به Server استفاده می‌شود.",
    expected: "rtl",
    note: "English-first, Persian body",
  },
  {
    id: "ex2",
    text: "Browser باید این مقدار را دریافت کند.",
    expected: "rtl",
    note: "starts with an English word",
  },
  {
    id: "ex3",
    text: "برای استفاده از HTTP API باید یک Request ارسال کنید.",
    expected: "rtl",
    note: "several English phrases",
  },
  {
    id: "ex4",
    text: "نسخه 2.5 در تاریخ 2026-12-16 منتشر شد.",
    expected: "rtl",
    note: "numbers in Persian",
  },
  {
    id: "ex5",
    text: "برای اطلاعات بیشتر به https://example.com/api مراجعه کنید.",
    expected: "rtl",
    note: "URL in Persian",
  },
  {
    id: "ex6",
    text: "سرویس روی 127.0.0.1:8080 اجرا می‌شود.",
    expected: "rtl",
    note: "IP and port in Persian",
  },
  {
    id: "ex7",
    text: "برای ارتباط با ما به ali@example.com ایمیل بزنید.",
    expected: "rtl",
    note: "email in Persian",
  },
  {
    id: "ex8",
    text: "برای انتخاب عنصر از document.querySelector() استفاده کنید.",
    expected: "rtl",
    note: "inline code token in Persian",
  },
  {
    id: "ex9",
    text: "برای نصب پکیج دستور npm install را اجرا کنید.",
    expected: "rtl",
    note: "command in Persian",
  },
  {
    id: "ex10",
    text: "از API (Application Programming Interface) استفاده کنید.",
    expected: "rtl",
    note: "parentheses, Persian-first",
  },
  {
    id: "ex11",
    text: "این قابلیت (Core مستقل از Browser) در نسخه جدید اضافه شده است.",
    expected: "rtl",
    note: "signs, Persian-first",
  },
  {
    id: "ex15",
    text: "برای اجرای درخواست HTTP از API استفاده کنید.",
    expected: "rtl",
    note: "blockquote body",
  },
  // The embedded absolute path balances the Latin and Persian letter counts to
  // an exact tie (confidence 0.5), which the detector conservatively leaves
  // undecided per §4.3 ("skip rather than apply an incorrect change") so the
  // element keeps the page's inherited direction.
  {
    id: "ex18",
    text: "فایل اصلی پروژه در /home/ali/project/src/main.go قرار دارد.",
    expected: "neutral",
    note: "path balances counts to an exact tie -> skipped (§4.3)",
  },
  {
    id: "ex19",
    text: "برای دریافت پروژه از git clone استفاده کنید.",
    expected: "rtl",
    note: "git command in Persian",
  },
  {
    id: "ex20",
    text: "آسیب‌پذیری CVE-2026-12345 در نسخه 2.1 گزارش شده است.",
    expected: "rtl",
    note: "CVE id in Persian",
  },
  {
    id: "ex21",
    text: "میزان مصرف CPU برابر با 75% و حافظه برابر با 16 GB است.",
    expected: "rtl",
    note: "percentage and value in Persian",
  },
];

/** §5 — punctuation and neutral characters must not flip the logical order. */
export const PUNCTUATION_CASES: TextFixture[] = [
  { id: "p-api", text: "(API)", expected: "ltr", note: "parenthesised English" },
  { id: "p-fa", text: "(نسخه جدید)", expected: "rtl", note: "parenthesised Persian" },
  {
    id: "p-mixed",
    text: "(API در Browser)",
    expected: "ltr",
    note: "English-dominant (API + Browser outweigh در)",
  },
  { id: "p-config", text: "[Config]", expected: "ltr", note: "bracketed English" },
  { id: "p-settings", text: "[تنظیمات API]", expected: "rtl", note: "bracketed Persian-first" },
  { id: "p-json", text: '{user: "Ali"}', expected: "ltr", note: "object literal" },
  { id: "p-apikey", text: "API-Key", expected: "ltr", note: "hyphenated identifier" },
  { id: "p-ver", text: "نسخه 2.5 منتشر شد.", expected: "rtl", note: "version in Persian sentence" },
  { id: "p-http", text: "HTTP 403", expected: "ltr", note: "status line" },
];

/** §6 — numbers and technical values have no inherent direction on their own. */
export const NUMBER_CASES: TextFixture[] = [
  { id: "n-phone", text: "+98 912 123 4567", expected: "neutral", note: "phone number" },
  { id: "n-ip", text: "192.168.1.10", expected: "neutral", note: "IP address" },
  { id: "n-ipport", text: "127.0.0.1:8080", expected: "neutral", note: "IP and port" },
  { id: "n-cidr", text: "192.168.1.0/24", expected: "neutral", note: "CIDR" },
  { id: "n-date", text: "2026-12-16", expected: "neutral", note: "date" },
  { id: "n-time", text: "14:30", expected: "neutral", note: "time" },
  { id: "n-ver", text: "v1.2.3", expected: "ltr", note: "version (leading letter)" },
  { id: "n-decimal", text: "1,234.56", expected: "neutral", note: "decimal" },
  { id: "n-neg", text: "-25", expected: "neutral", note: "negative" },
  { id: "n-pct", text: "75%", expected: "neutral", note: "percentage" },
  { id: "n-size", text: "16 GB", expected: "ltr", note: "value with unit" },
];

/** §7 / §14 — URLs, emails, paths, and technical identifiers are LTR on their own. */
export const TECHNICAL_TOKENS: TextFixture[] = [
  { id: "t-url", text: "https://example.com", expected: "ltr", note: "URL" },
  {
    id: "t-urlq",
    text: "https://example.com/api?user=ali&id=10",
    expected: "ltr",
    note: "URL with query",
  },
  { id: "t-email", text: "ali@example.com", expected: "ltr", note: "email" },
  { id: "t-domain", text: "api.example.com", expected: "ltr", note: "domain" },
  { id: "t-path", text: "/home/ali/project/src/main.go", expected: "ltr", note: "POSIX path" },
  { id: "t-winpath", text: "C:\\Users\\Ali\\project", expected: "ltr", note: "Windows path" },
  { id: "t-git", text: "git@github.com:AliHzSec/project.git", expected: "ltr", note: "git remote" },
  { id: "t-cve", text: "CVE-2026-12345", expected: "ltr", note: "CVE id" },
  { id: "t-jwt", text: "eyJhbGciOiJIUzI1NiJ9", expected: "ltr", note: "JWT segment" },
  { id: "t-endpoint", text: "GET /api/v1/users?id=10", expected: "ltr", note: "API endpoint" },
  { id: "t-flag", text: "--disable-cache", expected: "ltr", note: "CLI flag" },
];
