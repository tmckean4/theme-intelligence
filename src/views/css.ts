/** The whole stylesheet, served at /app.css. System fonts only, so nothing loads from a third party. */
import { RAMP_COLORS } from './ui';

const ramp = RAMP_COLORS.map((c, i) => `.r${i}{background:${c};color:${i >= 3 ? '#fff' : '#0e0e0e'}}`).join('\n');

export const CSS = `
:root{--ink:#0e0e0e;--muted:#6c6d66;--line:#e2e3dc;--paper:#f9faf5;--card:#ffffff;--lime:#f2f9a9;--accent:#365c7f;--blue:#257de0;--bull:#1b64be;--bear:#c2410c}
*{box-sizing:border-box}
html{font-size:15px}
body{margin:0;background:var(--paper);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;line-height:1.45}
a{color:var(--accent)}
a:hover{color:var(--ink)}
.wrap{max-width:1240px;margin:0 auto;padding:0 20px}
.top{background:var(--ink);color:#fff}
.top-row{display:flex;align-items:center;gap:28px;min-height:56px;flex-wrap:wrap}
.brand{color:#fff;font-weight:700;text-decoration:none;letter-spacing:.01em}
.top nav{display:flex;gap:4px;flex-wrap:wrap}
.top nav a{color:#d0d1ca;text-decoration:none;padding:6px 10px;border-radius:6px;font-size:.93rem}
.top nav a:hover{color:#fff;background:#232323}
.top nav a[aria-current=page]{color:var(--ink);background:var(--lime)}
.sample-banner{background:#fff4c2;border-bottom:1px solid #f2d675;font-size:.92rem}
.sample-banner .wrap{padding:9px 20px}
main{padding:22px 20px 40px}
h1{font-size:1.65rem;margin:4px 0 4px}
h2{font-size:1.15rem;margin:30px 0 10px}
h3{font-size:1rem;margin:18px 0 8px}
p.lead{color:var(--muted);margin:0 0 16px;max-width:860px}
.muted{color:var(--muted)}
.small{font-size:.86rem}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.grid{display:grid;gap:14px}
.g3{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.g2{grid-template-columns:repeat(auto-fit,minmax(380px,1fr))}
.panel h3{margin:0 0 8px;font-size:.95rem}
.panel ol{margin:0;padding-left:20px}
.panel li{margin:3px 0}
table{border-collapse:collapse;width:100%;background:var(--card)}
th,td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle;font-size:.92rem}
th{font-weight:600;color:var(--muted);font-size:.82rem;text-transform:uppercase;letter-spacing:.03em;background:#fbfbf8}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px}
.heat td.hc{text-align:center;font-weight:600;font-variant-numeric:tabular-nums;width:132px;border:2px solid #fff;border-radius:4px}
.heat td.hc-none{background:#efefef;color:#a3a49c}
.heat td.wk{width:34px;height:26px;border:2px solid #fff;padding:0}
.heat td.wk0{background:#f4f4f1}
.heat th.wkh{font-size:.7rem;white-space:nowrap;padding:6px 0;text-transform:none;overflow:visible}
.glyph{font-size:.75rem;opacity:.9}
${ramp}
.legend{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:.85rem;margin:8px 0}
.ramp{display:inline-flex}
.ramp span{display:inline-block;width:22px;height:12px}
.hc-none-key{display:inline-block;width:22px;text-align:center;background:#efefef;color:#a3a49c}
.legend-gap{width:12px}
.tag{display:inline-block;font-size:.76rem;padding:1px 7px;border-radius:999px;border:1px solid var(--line);background:#fbfbf8;white-space:nowrap}
.tag-accelerating,.tag-new{background:#e9f2fe;border-color:#b6d5f8}
.tag-cooling{background:#fdf0e8;border-color:#f7d9ca}
.tag-sample{background:#fff4c2;border-color:#f2d675}
.tag-stage{background:var(--lime);border-color:#dde98a}
.sent{font-size:.82rem;font-weight:600}
.sent-bullish{color:var(--bull)}
.sent-bearish{color:var(--bear)}
.sent-neutral{color:var(--muted)}
.sent-mixed{color:#6a4ce2}
form.filters{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:12px 0}
form.filters label{display:flex;flex-direction:column;font-size:.8rem;color:var(--muted);gap:3px}
form.filters select,form.filters input{font:inherit;font-size:.92rem;padding:5px 8px;border:1px solid #d0d1ca;border-radius:6px;background:#fff;color:var(--ink);min-width:130px}
form.filters button{font:inherit;padding:6px 14px;border-radius:6px;border:1px solid var(--ink);background:var(--ink);color:#fff;cursor:pointer}
form.filters a{font-size:.88rem;padding:6px 4px}
.tabs{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff}
.tabs a{padding:5px 12px;text-decoration:none;color:var(--ink);font-size:.9rem;border-right:1px solid var(--line)}
.tabs a:last-child{border-right:0}
.tabs a[aria-current]{background:var(--ink);color:#fff}
.toolbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:10px 0}
.items li{margin:0 0 9px;list-style:none}
.items{padding:0;margin:0}
.items .meta{font-size:.82rem;color:var(--muted)}
.bars{display:grid;grid-template-columns:96px 1fr 34px;gap:4px 8px;align-items:center;font-size:.84rem}
.bar{height:8px;background:#eeefe9;border-radius:4px;overflow:hidden}
.bar i{display:block;height:100%;background:var(--blue);border-radius:4px}
.bar i.w0{width:0}${Array.from({ length: 20 }, (_, i) => `.bar i.w${(i + 1) * 5}{width:${(i + 1) * 5}%}`).join('')}
.kpi{display:flex;gap:18px;flex-wrap:wrap;margin:6px 0 10px}
.kpi div{min-width:90px}
.kpi b{display:block;font-size:1.35rem}
.kpi span{font-size:.8rem;color:var(--muted)}
.timeline{list-style:none;padding:0;margin:0;border-left:2px solid var(--line)}
.timeline li{position:relative;padding:4px 0 10px 16px}
.timeline li::before{content:"";position:absolute;left:-6px;top:10px;width:10px;height:10px;border-radius:50%;background:#fff;border:2px solid var(--blue)}
.timeline li.ch-etf::before{border-color:#f47230}
.timeline li.ch-institutional::before{border-color:#008a17}
.timeline .day{font-variant-numeric:tabular-nums;color:var(--muted);font-size:.84rem;margin-right:6px}
svg.trend{width:100%;max-width:420px;height:auto}
svg .ax{font-size:10px;fill:#6c6d66}
.spark{vertical-align:middle}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
details summary{cursor:pointer;color:var(--accent);font-size:.9rem}
.foot{border-top:1px solid var(--line);padding:16px 20px 30px;color:var(--muted);font-size:.84rem}
dl.facts{display:grid;grid-template-columns:200px 1fr;gap:6px 16px;margin:0}
dl.facts dt{color:var(--muted)}
dl.facts dd{margin:0}
@media (max-width:700px){dl.facts{grid-template-columns:1fr}.heat td.hc{width:auto}}
`;
