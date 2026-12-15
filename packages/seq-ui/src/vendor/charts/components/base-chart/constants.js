const ruNames = {
  MMMM: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
  MMM: ["Янв", "Февр", "Март", "Апр", "Май", "Июнь", "Июль", "Авг", "Сент", "Окт", "Нояб", "Дек"],
  WWWW: ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"],
  WWW: ["Вск", "Пнд", "Втр", "Срд", "Чтв", "Птн", "Сбт"]
};
const TEMPLATES_MAPPER = {
  "{M}/{D}": "{DD}.{MM}",
  "{M}/{D}\n{YYYY}": "{DD}.{MM}.{YYYY}",
  "{h}{aa}": "{HH}:{mm}",
  "{h}{aa}\n{M}/{D}/{YY}": "{HH}:{mm}",
  "{h}{aa}\n{M}/{D}": "{D} {MMM}",
  "{h}:{mm}{aa}": "{HH}:{mm}",
  "{h}:{mm}{aa}\n{M}/{D}/{YY}": "{HH}:{mm}",
  "{h}:{mm}{aa}\n{M}/{D}": "{D} {MMM}",
  ":{ss}": "{HH}:{mm}:{ss}",
  ":{ss}\n{M}/{D}/{YY} {h}:{mm}{aa}": "{HH}:{mm}:{ss}",
  ":{ss}\n{h}:{mm}{aa}": "{HH}:{mm}:{ss}",
  "{YYYY}-{MM}-{DD} {h}:{mm}{aa}": "{DD}.{MM}.{YYYY} {HH}:{mm}"
};
const CHART_OFFSETS = {
  LINE_AND_TOOLTIP: 10,
  CELL_AND_TOOLTIP: 4,
  TOOLTIP_LEDGE: 10,
  Y_LABEL: 2,
  ANNOTATION_TRIGGER: 4
};
const CHART_SIZES = {
  WIDTH: 1100,
  HEIGHT: 540,
  Y_AXIS_WIDTH: 50,
  ANNOTATION_TRIANGLE: 11
};
const CHART_FONT = "12px Onest,Arial,Helvetica,sans-serif";
const CHART_COLORS = {
  TICK: "transparent",
  GRID: "#6183A21A",
  LABEL: "black",
  LOADER: "#005BFF"
};
const s = 1;
const m = s * 60;
const h = m * 60;
const d = h * 24;
const mo = d * 30;
const y = d * 365;
const TIME_INCREASES = [
  // minute divisors (# of secs)
  s,
  s * 2,
  s * 5,
  s * 10,
  s * 15,
  s * 30,
  // hour divisors (# of mins)
  m,
  m * 2,
  m * 5,
  m * 10,
  m * 15,
  m * 30,
  // day divisors (# of hrs)
  h,
  h * 2,
  h * 3,
  h * 4,
  h * 6,
  h * 8,
  h * 12,
  // month divisors TODO: need more?
  d,
  d * 2,
  d * 3,
  d * 4,
  d * 5,
  d * 6,
  d * 7,
  d * 8,
  d * 9,
  d * 10,
  d * 15,
  // year divisors (# months, approx)
  mo,
  mo * 2,
  mo * 3,
  mo * 4,
  mo * 6,
  // century divisors
  y,
  y * 2,
  y * 5,
  y * 10,
  y * 25,
  y * 50,
  y * 100
];
const TIME_VALUES = [
  [3600 * 24 * 365, "{YYYY}", null, null, null, null, null, null, 1],
  [3600 * 24 * 28, "{MMM}", "\n{YYYY}", null, null, null, null, null, 1],
  [3600 * 24, "{M}/{D}", null, null, null, null, null, null, 1],
  [3600, "{h}{aa}", "\n{M}/{D}/{YY}", null, "\n{M}/{D}", null, null, null, 1],
  [60, "{h}:{mm}{aa}", "\n{M}/{D}/{YY}", null, "\n{M}/{D}", null, null, null, 1],
  [1, ":{ss}", "\n{M}/{D}/{YY} {h}:{mm}{aa}", null, "\n{M}/{D} {h}:{mm}{aa}", null, "\n{h}:{mm}{aa}", null, 1],
  [1e-3, ":{ss}.{fff}", "\n{M}/{D}/{YY} {h}:{mm}{aa}", null, "\n{M}/{D} {h}:{mm}{aa}", null, "\n{h}:{mm}{aa}", null, 1]
];
const TICK_COUNT = {
  MIN: 5,
  AVG: 10,
  MAX: 20
};
const TICK_BREAKPOINTS = {
  MIN: 580,
  AVG: 1200
};
export {
  CHART_COLORS,
  CHART_FONT,
  CHART_OFFSETS,
  CHART_SIZES,
  TEMPLATES_MAPPER,
  TICK_BREAKPOINTS,
  TICK_COUNT,
  TIME_INCREASES,
  TIME_VALUES,
  ruNames
};
