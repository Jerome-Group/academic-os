export const theme = `
:root{color-scheme:light;--fg:#162c2b;--tone:#5b6b69;--line:#dee5df;--faint:#f6f8f5;--green:#135e4c;--space:clamp(15px,3vw,30px);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--fg);background:#f5f6f2;font-variant-numeric:tabular-nums}
*{box-sizing:border-box}body,h1,h2,p,fieldset{margin:0}h1,h2,b,strong{font-weight:620}h1,h2{letter-spacing:-.035em}h1{font-size:21px;display:flex;align-items:center;gap:11px}h2{font-size:19px}small{color:var(--tone);font-size:12px;display:block;font-weight:450}p{font-size:14px;color:#394d49;overflow-wrap:anywhere}
.sr,fieldset input{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.wrap{width:min(1180px,100% - 2 * var(--space));margin:auto}
header{border-bottom:1px solid var(--line);background:white}
header .wrap,.heading,summary,.spend>div,header a{display:flex;align-items:center;gap:14px}
header .wrap{min-height:74px}header small{margin-left:auto}header a{text-decoration:none;font-size:13px;font-weight:550;color:var(--fg);border-radius:8px;border:1px solid #cad4ce;padding:8px 13px;gap:7px}header a:hover,summary:hover{background:var(--faint)}header svg{width:16px;height:16px}
.mark{background:#104f43;color:white;border-radius:10px;padding:7px;display:grid}.book{height:22px;width:22px}.semester{border-left:1px solid var(--line);padding-left:13px;letter-spacing:.03em;font-size:14px;color:var(--tone);font-weight:530}
.alert{margin:26px auto 22px;background:#e4f1e9;border:1px solid #c6dfcf;color:#165945;padding:20px 23px;border-radius:15px}.alert>div{display:flex;align-items:flex-start;gap:14px}.alert svg{width:24px;height:24px;flex:none;margin-top:2px}.alert p{margin-top:3px}.warning{background:#fff5ec;color:#7e3617;border-color:#f0d4bc}
ul{margin:16px 0 0 38px;padding:0;list-style:none}li{padding:10px 0;border-top:1px solid #ecd6c2;font-size:14px;color:var(--fg)}li:last-child{padding-bottom:0}li small{display:inline;margin-left:6px}strong{display:block;overflow-wrap:anywhere;margin-bottom:4px}
.layout{display:grid;grid-template-columns:minmax(0,2.12fr) minmax(305px,1fr);align-items:start;gap:20px}
.panel{border:1px solid var(--line);border-radius:14px;background:white;overflow:hidden;box-shadow:0 2px 3px #263e2b05}
.heading{justify-content:space-between;min-height:70px;padding:14px 22px}
fieldset{border:0;display:flex;padding:3px;border-radius:9px;background:#f0f3ef;min-width:0}fieldset label span{cursor:pointer;display:block;padding:6px 12px;color:#51635f;border-radius:7px;font-size:12px;font-weight:550;white-space:nowrap}fieldset :checked+span{background:white;color:#183e34;box-shadow:0 1px 4px #16352e26}
:focus-visible,fieldset input:focus-visible+span{outline:3px solid #167cbb;outline-offset:-3px}
.line{display:grid;grid-template-columns:1.1fr repeat(3,1fr) 18px;gap:5px;align-items:center;padding:11px 22px}
.labels{font-size:13px;line-height:1.5;font-weight:550;background:var(--faint);border-top:1px solid var(--line)}
summary{cursor:pointer;list-style:none;padding:14px 22px;min-height:62px;font-size:14px}summary::-webkit-details-marker{display:none}.target{margin-right:auto;overflow-wrap:anywhere}.target small{margin-top:1px}
details{border-top:1px solid var(--line)}.arrow{color:#647771;flex:none}details[open] .arrow{transform:rotate(180deg)}details[open]>summary{background:#f2f7f3}
.details{padding:14px 22px 18px;background:#fbfcfa;border-top:1px solid #e5eae6;overflow-wrap:anywhere;font-size:13px}.details p{margin:4px 0;line-height:1.55}.course .details>div+div{border-top:1px dashed var(--line);margin-top:12px;padding-top:12px}
.badge{display:inline-flex;align-items:center;gap:6px;line-height:1.2;font-size:12px;font-weight:560;padding:5px 9px;border-radius:7px;white-space:nowrap}
.badge:before{content:"";background:currentColor;width:6px;height:6px;border-radius:50%}
.badge.good{color:#176046;background:#e7f4eb}.badge.waiting{color:#76531e;background:#fcf3df}.badge.action{color:#972e23;background:#ffebe6}.badge.off{color:#556362;background:#f0f3f2}
.courses:has([value="action"]:checked) .course:not(.action),.courses:has([value="waiting"]:checked) .course:not(.waiting),.none{display:none}
.courses:not(:has(.course)) .none,.courses:has([value="action"]:checked):not(:has(.course.action)) .none,.courses:has([value="waiting"]:checked):not(:has(.course.waiting)) .none{display:block;padding:25px 22px}
.services summary{min-height:74px;gap:10px}.usage{margin-top:18px}.usage .heading{min-height:56px;padding-bottom:11px}.usage h2{font-size:16px}.spend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));font-size:14px}.spend>div,.spend summary{border-top:1px solid var(--line);justify-content:space-between;padding:14px 22px}.spend details{border:0}.spend>:last-child{border-left:1px solid var(--line)}
footer{padding:23px 2px 32px;font-size:12px;color:var(--tone)}
@media(max-width:960px){.layout{grid-template-columns:1fr}.usage{margin-top:16px}.services summary{min-height:60px}}
@media(max-width:620px){
:root{--space:12px}header .wrap{min-height:64px;gap:5px;position:relative}h1{font-size:18px;gap:8px}.semester{font-size:12px;padding-left:8px}header a{margin-left:auto;padding:8px 10px}header small{position:absolute;top:72px;right:0;font-size:11px}.alert{margin:34px auto 14px;padding:15px}.alert>div{gap:9px}.alert p{font-size:13px}ul{margin-left:0}li small{margin:5px 0;display:block}
h2{font-size:17px}.heading{padding:12px 13px;min-height:57px;gap:5px;flex-wrap:wrap}fieldset label span{padding:6px 8px;font-size:11px}.line{grid-template-columns:1.12fr 1fr 1fr 1fr 14px;padding:11px 10px;gap:4px}.line small{font-size:10px}.line b,.labels{font-size:12px}.labels{align-items:baseline;line-height:1.25}.labels small{margin-top:3px;max-width:52px}
.badge{font-size:11px;padding:5px 6px;gap:4px}.line .badge:before{display:none}.arrow{width:14px}.spend{grid-template-columns:1fr}.spend>:last-child{border-left:none}.spend>div,.spend summary,summary,.details{padding:12px 14px}
}
@media(max-width:360px){.line{gap:2px;padding:9px 6px}.line .badge{white-space:normal;padding:4px 2px;overflow-wrap:anywhere}.line b,.labels{font-size:11px}}
@media(prefers-color-scheme:dark){
:root{color-scheme:dark;--fg:#e1ece9;--tone:#adc1bb;--line:#324541;--faint:#223734;color:var(--fg);background:#11201f}
header,.panel{background:#182a29}header a{border-color:#455852}.alert{background:#163a31;color:#b0efcf;border-color:#275346}.warning{background:#39291d;color:#ffd1ae;border-color:#63462d}p{color:#c7d6d1}li{border-color:#614638}fieldset{background:#0f1e1c}fieldset label span{color:#c0d4cc}fieldset :checked+span{background:#31574c;color:white}.badge.good{background:#174335;color:#acf3cc}.badge.waiting{background:#45351e;color:#ffdd9e}.badge.action{background:#542d2b;color:#ffc6bd}.badge.off{background:#263734;color:#c0c9c7}details[open]>summary{background:#223936}.details{background:#162522;border-color:var(--line)}.arrow{color:#a6bdb5}
}
`;
