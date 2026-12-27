// Shared by the desktop reader and the self-contained HTML download.
export const reportCss = `
.dlr-reader{container:reader/inline-size;display:flex;flex-direction:column;height:100%;min-height:0;isolation:isolate;background:#f5f7f6}
.dlr-tools,.dlr-actions,.dlr-tool{display:flex;align-items:center;gap:5px}
.dlr-tools{justify-content:space-between;flex:none;padding:8px 10px;border-bottom:1px solid #e6e9e8;color:#46534e;background:white;font-size:12px;line-height:18px}
.dlr-tool{cursor:pointer;padding:6px 8px;border-radius:7px;font-weight:500;white-space:nowrap}
.dlr-tool:hover{background:#eff4f2}
.dlr-tool:disabled{opacity:.5;cursor:wait}
.dlr-tool:focus-visible,.dlr :is(a,summary):focus-visible{outline:2px solid #1c8072;outline-offset:1px}
.dlr-tool.dlr-download{background:#163f3a;color:#fff;padding-inline:11px}
.dlr-tool.dlr-download:hover{background:#26665c}
.dlr-tools [role=menu]{width:min(280px,85cqi);max-height:min(65vh,440px);overflow:auto}
.dlr-notice{font-size:12px;line-height:20px;text-align:center;padding:4px;color:#0f675c;background:#def1e9}
.dlr-scroll{min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#cbd6d1 transparent}
@container reader (max-width:370px){.dlr-tool span{display:none}.dlr-tools,.dlr-actions{gap:1px}.dlr-tool{padding-inline:5px}}
.dlr{--ink:#162f2c;--base:#354643;--light:#647570;--accent:#0b7261;--line:#dee7e2;--signal:#c24725;--sheet:#fff;
 container:paper/inline-size;max-width:880px;margin:auto;padding:clamp(10px,3%,24px);box-sizing:border-box;overflow-wrap:anywhere;background:#f5f7f6;color:var(--base);
 font:14px/1.82 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;text-align:left}
.dlr *{box-sizing:border-box}
.dlr :is(h1,h2,h3,h4,h5,h6,p,ul,ol,dl,dd,figure,blockquote,pre,hr){margin:0}
.dlr svg{display:inline-block;flex:none;vertical-align:middle}
.dlr :is(h1,h2,h3,h4,h5,h6,strong,b){color:var(--ink);font-weight:650}
.dlr [data-dir="-1"]{--sign:var(--signal);--bar:#e5774b}
.dlr [data-dir="1"]{--sign:var(--accent);--bar:#32a589}
.dlr-cover,.dlr-chart,.dlr-body>section,.dlr-scope,.dlr-focus{border:1px solid var(--line);border-radius:14px;background:var(--sheet);margin-bottom:12px}
.dlr-cover{overflow:hidden;box-shadow:0 3px 12px #0d3d3410}
.dlr-hero{position:relative;background:radial-gradient(ellipse at 100% 20%,#3e8374,transparent 63%),#103e38;color:white;isolation:isolate}
.dlr-hero:before{content:"";position:absolute;inset:0;z-index:-2;background:repeating-radial-gradient(ellipse at 100% 120%,transparent 0 14px,#c3eacb26 15px,transparent 16px 23px);mask-image:linear-gradient(90deg,transparent 37%,black)}
.dlr-photo{position:absolute;right:0;top:0;width:51%;height:100%;object-fit:cover;object-position:center 73%;z-index:-1;mask-image:linear-gradient(to right, transparent,#000 76%)}
.dlr-hero-text{position:relative;padding:clamp(17px,4.8cqi,36px);background:linear-gradient(90deg,#103e38 0%,#103e38cb 40%,transparent 90%)}
.dlr-byline,.dlr-hero p,.dlr-tag,.dlr-focus p,.dlr summary,.dlr footer,.dlr footer a{display:flex;align-items:center;gap:7px}
.dlr-byline{color:#e2f4ef;font-weight:550;font-size:12px;letter-spacing:.02em;flex-wrap:wrap}
.dlr-byline svg{color:#a7edc8}
.dlr-byline span{font-size:10px;font-weight:450;color:#d6f2e7;letter-spacing:.06em;line-height:18px;border:1px solid #b9f3db44;padding:0 6px;border-radius:5px}
.dlr h1{max-width:80%;font-size:clamp(21px,5.3cqi,34px);line-height:1.3;letter-spacing:.01em;color:#fff;margin:10px 0 0;text-wrap:balance;text-shadow:0 1px 8px #103e3855}
.dlr-hero p{font-size:clamp(11px,2.65cqi,14px);line-height:1.5;margin-top:12px;color:white;flex-wrap:wrap;gap:4px 6px;text-shadow:0 1px 4px #0f3934}
.dlr-hero p span:last-child{color:#def0e8}
.dlr-metrics{display:flex;padding:17px 0;line-height:1.4}
.dlr-metrics>div{flex:1;min-width:0;text-align:center;padding:0 3px}
.dlr-metrics>div+div{border-left:1px solid var(--line)}
.dlr-metrics>div:last-child{flex:1.24}
.dlr-metrics dt{font-size:clamp(11px,2.8cqi,14px);color:var(--light)}
.dlr-metrics dd:first-of-type{color:var(--ink);font:650 clamp(19px,5.4cqi,32px)/1.18 "Segoe UI",Arial,sans-serif;letter-spacing:-.025em;margin:5px 0}
.dlr-metrics dd.dlr-wide{font-size:clamp(16px,5.1cqi,32px)}
.dlr-metrics dd:last-child{font-size:clamp(11px,2.5cqi,13px);color:var(--light)}
.dlr-metrics dd.dlr-delta{color:var(--sign);font-size:clamp(11px,2.7cqi,14px);font-weight:600;margin-bottom:3px}
.dlr-focus,.dlr-chart,.dlr-body>section,.dlr-scope{padding:clamp(15px,4.3cqi,30px)}
.dlr-focus{background:linear-gradient(110deg,#fff7ec,white);border-color:#f1dcc4}
.dlr-tag{font-size:12px;line-height:18px;color:#a94b18;letter-spacing:.05em;font-weight:650}
.dlr-focus h2,.dlr-chart figcaption{font-size:clamp(16px,3.7cqi,21px);line-height:1.5;text-wrap:pretty;color:var(--ink);font-weight:650}
.dlr-focus h2{margin:7px 0 4px;text-wrap:balance}
.dlr-focus p{font-size:13px;color:#67564a;font-weight:500}
.dlr-focus strong{color:var(--sign);padding-left:4px}
.dlr summary{cursor:pointer;font-weight:550;color:var(--accent);width:fit-content;font-size:13px;list-style:none}
.dlr summary::-webkit-details-marker{display:none}
.dlr details[open]>summary svg:last-child{transform:rotate(180deg)}
.dlr-focus summary{margin-top:9px}
.dlr-focus ul{padding-left:18px;font-size:13px}
.dlr-focus li{list-style:disc;margin-top:9px}
.dlr li::marker{color:var(--accent);font-weight:600}
.dlr-chart figcaption{margin-bottom:4px}
.dlr-series{display:grid;align-items:center;gap:8px;grid-template-columns:minmax(0,1.45fr) auto minmax(0,1fr) 34px;font-size:clamp(12px,2.75cqi,14px);line-height:1.5;padding:7px 0;--sign:var(--light)}
.dlr-series span:first-child{color:var(--ink);font-weight:500;text-wrap:balance}
.dlr-series span:nth-child(2){min-width:72px;white-space:nowrap;text-align:center;color:var(--light)}
.dlr-series div{height:7px;border-radius:9px;background:#f1f3f2}
.dlr-series i{display:block;height:100%;border-radius:9px;background:var(--bar)}
.dlr-series b{color:var(--sign);text-align:right}
.dlr-series.dlr-legend{color:var(--light);font-size:11px;text-align:right;padding:4px 0}
.dlr-series:last-child{padding-bottom:0}
.dlr-index{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:13px;margin:18px 0}
.dlr-index a{color:var(--accent);text-underline-offset:3px}
.dlr-reader .dlr-index{display:none}
.dlr-scope{font-size:13px;color:var(--light);padding-block:12px}
.dlr-scope summary{width:100%;justify-content:space-between}
.dlr-scope[open] summary{margin-bottom:8px}

.dlr-body>section{scroll-margin-top:12px}
.dlr-body :is(h1,h2){font-size:clamp(17px,4cqi,23px);line-height:1.5;color:var(--ink);border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:14px;text-wrap:pretty}
.dlr-body h3{font-size:16px;line-height:1.6;margin-top:19px}
.dlr-body :is(h4,h5,h6){font-size:14px;margin-top:15px}
.dlr-body :is(p,blockquote,ol,ul,pre,.dlr-table,aside){margin:12px 0}
.dlr-body :is(ol,ul){padding-left:1.45em}
.dlr-body ul{list-style:disc}
.dlr-body ol{list-style:decimal}
.dlr-body li{margin:9px 0;padding-left:3px}
.dlr-body ol>li+li{border-top:1px solid #eef2ef;margin-top:16px;padding-top:16px}
.dlr-body ol>li>strong:first-child{display:block;font-size:1.07em;line-height:1.65;margin-bottom:4px}
.dlr-body a,.dlr footer a{color:var(--accent);text-underline-offset:3px;text-decoration:underline}
.dlr-body hr{border:0;border-top:1px solid var(--line);margin:20px 0}
.dlr-body hr:last-child{display:none}
.dlr-body blockquote,.dlr-body aside{background:#eff7f4;padding:10px 12px;border-left:3px solid #5d9b8c;border-radius:0 8px 8px 0;color:#38655b;font-size:.94em}
.dlr-body :is(p,blockquote,ol,ul,pre,.dlr-table,aside):first-child{margin-top:0}
.dlr-body :is(p,blockquote,ol,ul,pre,.dlr-table,aside):last-child{margin-bottom:0}
.dlr-body code{font: .91em/1.7 Consolas,monospace;color:#116550;background:#edf5f1;border-radius:4px;padding:2px 4px}
.dlr-body pre{overflow:auto;padding:12px;border-radius:8px;background:#edf5f1}
.dlr-body pre code{padding:0}
.dlr-table{max-width:100%;overflow:auto;border-radius:9px;border:1px solid var(--line);scrollbar-width:thin}
.dlr-table table{width:100%;border-collapse:separate;border-spacing:0;text-align:left;font-size:13px;line-height:1.65}
.dlr-table :is(td,th){padding:9px 11px;min-width:6em;border:none;border-bottom:1px solid #eaf0ed;vertical-align:middle;overflow-wrap:normal;word-break:normal}
.dlr-table :is(th,tr[data-total] td){font-weight:600;background:#eaf4f0;color:#1a5d50}
.dlr-table tr:last-child td{border-bottom:none}
.dlr-table [data-number]{text-align:right}
.dlr-table td[data-number]{white-space:nowrap}
.dlr-table tr>:first-child{position:sticky;left:0;box-shadow:1px 0 #eaf0ed;min-width:8.8em}
.dlr-table tr>:first-child:nth-last-child(3){min-width:7.5em}
.dlr-table td:first-child{background:white;color:var(--ink)}
.dlr-table tr:hover td{background:#f6f9f8}
.dlr footer{justify-content:space-between;color:var(--light);font-size:12px;font-weight:600;padding:6px 5px 15px}
.dlr footer a{font-weight:500;text-decoration:none}
@container paper (min-width:600px){
 .dlr-body{font-size:15px}
 .dlr-metrics{padding:23px 0}
 .dlr-focus p,.dlr summary,.dlr-focus ul,.dlr-table table,.dlr-byline{font-size:14px}
 .dlr-chart figcaption{margin-bottom:8px}
 .dlr-series{grid-template-columns:1.1fr 120px 1fr 50px;gap:16px;padding:10px 0}
 .dlr-cover,.dlr-chart,.dlr-body>section,.dlr-scope,.dlr-focus{margin-bottom:18px}
}
@container paper (max-width:320px){
 .dlr-hero-text{padding:14px}
 .dlr-series{gap:5px;grid-template-columns:1.25fr auto 0.5fr 29px}
 .dlr-series span:nth-child(2){min-width:62px}
 .dlr-metrics dd:first-of-type{font-size:16px}
 .dlr-metrics dd.dlr-wide{font-size:14px}
 .dlr-metrics dt{font-size:10px}
}
@media print{
 .dlr{max-width:none;padding:0;background:white;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .dlr-table,.dlr-body pre{overflow:visible}
 .dlr-table :is(td,th){min-width:0;padding:4px;font-size:10px;overflow-wrap:anywhere;position:static}
 .dlr-cover,.dlr-focus,.dlr-chart,.dlr tr{break-inside:avoid}
 .dlr details::details-content{content-visibility:visible}
 .dlr footer,.dlr summary svg,.dlr-index{display:none}
 .dlr h2,.dlr h3{break-after:avoid}
}
`;
