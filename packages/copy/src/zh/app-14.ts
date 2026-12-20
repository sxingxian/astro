import type { app } from "../app.ts";

/** App wording in Simplified Chinese, part 14: the detailed Zi Wei chart. */
export const zhApp14: Partial<Record<keyof typeof app, string>> = {
  "app.chart.view_label": "命盘详细程度",
  "app.chart.view_simple": "简洁",
  "app.chart.view_detailed": "详细",
  "app.chart.detail_off": "这张命盘暂时无法显示详细版，下面是简洁版。",
  "app.chart.lords": "命主 {life} · 身主 {body}",
  "app.chart.pillars": "四柱",
  "app.chart.pillar_year": "年",
  "app.chart.pillar_month": "月",
  "app.chart.pillar_day": "日",
  "app.chart.pillar_hour": "时",
  "app.chart.lunar_date": "农历{month}月{day}日 · {hour}时",
  "app.chart.lunar_date_leap": "农历闰{month}月{day}日 · {hour}时",
  "app.chart.age": "虚岁 {age}",
  "app.chart.sun_used": "按真太阳时定时辰",
  "app.chart.sun_chosen": "按你选的时辰",
  "app.chart.d_aux": "吉星与煞星",
  "app.chart.d_minor": "杂曜",
  "app.chart.d_spirits": "十二神",
  "app.chart.d_decade": "大限：{from}–{to} 岁（{start}–{end}）",
  "app.chart.d_small": "小限：{ages} 岁",
  "app.chart.d_year_ages": "流年经过：{ages} 岁",
  "app.chart.d_direction": "方位：{direction}",
  "app.chart.d_trines": "三方四正：{a}、{b}会照，{c}对照。"
};
