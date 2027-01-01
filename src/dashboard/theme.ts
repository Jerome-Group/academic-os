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
nav{display:flex;gap:26px;border-bottom:1px solid var(--line);margin:10px 0 20px}
nav a,.shortcut{color:var(--tone);font-size:14px;font-weight:550;text-decoration:none}
nav a{border-bottom:3px solid transparent;padding:12px 2px}
nav a:hover,nav a[aria-current]{color:var(--fg);border-color:var(--green)}
nav+.alert{margin-top:0}
.shortcut{display:flex;align-items:center;justify-content:space-between;padding:16px 19px;margin-top:16px;border-radius:12px;border:1px solid var(--line);background:var(--faint)}
.shortcut b,.shortcut:hover,.issue b{color:var(--fg)}
.metrics,.run{display:grid;align-items:center;border-top:1px solid var(--line)}
.metrics{grid-template-columns:repeat(4,minmax(0,1fr));padding:20px 0;background:var(--faint)}
.metrics>div{padding:0 22px;overflow-wrap:anywhere}.metrics>div+div{border-left:1px solid var(--line)}
.metrics b{display:block;font-size:clamp(22px,2.5vw,32px);letter-spacing:-.04em;margin:4px 0}
.run{grid-template-columns:minmax(215px,1.8fr) 1.15fr 1fr 1fr .75fr;gap:12px;padding:16px 22px;font-size:14px}
.run>div:last-child{text-align:right}.run>div small{margin-top:2px}
.headings{font-size:12px;font-weight:550;background:var(--faint);color:var(--tone);padding-top:9px;padding-bottom:9px}
.headings span:last-child{text-align:right}.mobile,.period{display:none}
.periods:has([value="all"]:checked) .period.all,.periods:has([value="week"]:checked) .period.week,.periods:has([value="month"]:checked) .period.month,.periods:has([value="today"]:checked) .period.today{display:block}
.foot{padding:0 22px 14px}.foot:empty{display:none}.table+.foot{padding-top:8px}
.table table{border-spacing:0;width:100%;text-align:right;font-size:14px}
.table td,.table th{padding:13px 22px;border-top:1px solid var(--line)}
.table th{font-weight:550}.table th:first-child{text-align:left}.table thead{color:var(--tone);font-size:12px}
.extra,.periods{margin-bottom:17px}.rate{padding:0 2px}
.issue{border-top:1px solid var(--line);display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:16px 22px;font-size:14px}
.issue p{margin-left:auto}
footer{padding:23px 2px 32px;font-size:12px;color:var(--tone)}
.run-row{display:flex;align-items:center;justify-content:space-between;padding:13px 22px;gap:10px;border-top:1px solid var(--line)}
.run-row small,.actions small,.extra small{display:block}.run-row p{font-size:13px;margin:3px 0}.result{text-align:right}
.actions{margin-top:16px}.actions button{padding:8px 14px;min-height:40px;min-width:138px;cursor:pointer;background:var(--faint);color:var(--fg);border:1px solid var(--line);font:inherit;font-weight:600;font-size:14px;border-radius:9px}
.actions .heading button{background:#135e4c;color:white;border-color:transparent}
.actions button:hover:enabled{box-shadow:0 0 0 2px #40907870}.actions button:disabled{opacity:.55;cursor:default}.actions button:focus-visible{outline:3px solid #579f8f}
@media(max-width:850px){
 .metrics{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:20px}.metrics>div:nth-child(3){border-left:0}
 .run{grid-template-columns:minmax(0,1fr) minmax(0,1fr);padding:16px;gap:7px 14px}
 .run>div:first-child{grid-column:1;grid-row:1}.run>div:nth-child(2){grid-column:1/-1;grid-row:2}
 .run>div:last-child{grid-column:2;grid-row:1}.headings{display:none}.mobile{display:block}
 .table th,.table td{padding:12px 14px}
}
@media(max-width:960px){.layout{grid-template-columns:1fr}.usage{margin-top:16px}.services summary{min-height:60px}}
@media(max-width:620px){
.run-row{padding:14px 12px}.run-row b{font-size:14px}.actions button{font-size:13px;min-width:115px;padding:8px}.actions .heading{gap:10px}
nav{margin:24px 0 14px;justify-content:space-between;gap:5px}nav a{font-size:13px;padding:10px 3px}
.foot{padding:0 13px 10px}.issue{gap:8px;padding:14px}.issue p{margin-left:0}.shortcut{font-size:13px;padding:12px 10px}
.metrics>div{padding:0 13px}.metrics b{font-size:21px}.metrics small{font-size:11px}
.table table,.table tbody,.table th,.table td{display:block}.table thead{display:none}.table th{grid-column:1/-1;padding-bottom:0}
.table tr{display:grid;grid-template-columns:1fr 1fr}.table td{text-align:left;border:0;font-size:14px;padding:9px 14px}
.table td:before{content:attr(data-label);display:block;color:var(--tone);font-size:11px}
:root{--space:12px}header .wrap{min-height:64px;gap:5px;position:relative}h1{font-size:18px;gap:8px}.semester{font-size:12px;padding-left:8px}header a{margin-left:auto;padding:8px 10px}header small{position:absolute;top:72px;right:0;font-size:11px}.alert{margin:34px auto 14px;padding:15px}.alert>div{gap:9px}.alert p{font-size:13px}ul{margin-left:0}li small{margin:5px 0;display:block}
h2{font-size:17px}.heading{padding:12px 13px;min-height:57px;gap:5px;flex-wrap:wrap}fieldset label span{padding:6px 8px;font-size:11px}.line{grid-template-columns:1.12fr 1fr 1fr 1fr 14px;padding:11px 10px;gap:4px}.line small{font-size:10px}.line b,.labels{font-size:12px}.labels{align-items:baseline;line-height:1.25}.labels small{margin-top:3px;max-width:52px}
.badge{font-size:11px;padding:5px 6px;gap:4px}.line .badge:before{display:none}.arrow{width:14px}.spend{grid-template-columns:1fr}.spend>:last-child{border-left:none}.spend>div,.spend summary,summary,.details{padding:12px 14px}
}
@media(max-width:360px){nav a{font-size:12px;padding:10px 0}.line{gap:2px;padding:9px 6px}.line .badge{white-space:normal;padding:4px 2px;overflow-wrap:anywhere}.line b,.labels{font-size:11px}}
@media(prefers-color-scheme:dark){
nav a[aria-current],nav a:hover{border-color:#8bd4bb}
:root{color-scheme:dark;--fg:#e1ece9;--tone:#adc1bb;--line:#324541;--faint:#223734;color:var(--fg);background:#11201f}
header,.panel{background:#182a29}header a{border-color:#455852}.alert{background:#163a31;color:#b0efcf;border-color:#275346}.warning{background:#39291d;color:#ffd1ae;border-color:#63462d}p{color:#c7d6d1}li{border-color:#614638}fieldset{background:#0f1e1c}fieldset label span{color:#c0d4cc}fieldset :checked+span{background:#31574c;color:white}.badge.good{background:#174335;color:#acf3cc}.badge.waiting{background:#45351e;color:#ffdd9e}.badge.action{background:#542d2b;color:#ffc6bd}.badge.off{background:#263734;color:#c0c9c7}details[open]>summary{background:#223936}.details{background:#162522;border-color:var(--line)}.arrow{color:#a6bdb5}
}
.insights{margin-bottom:20px;--pad:clamp(16px,2.6vw,32px)}
.insights h3{margin:0;font-size:16px;font-weight:600;letter-spacing:-.025em}
.tools,.switches,.switches a,.model-line b,.composition span{display:flex;align-items:center}
.insights .tools{padding:18px var(--pad);gap:12px;flex-wrap:wrap}
.tools h2,.tools h3{margin-right:auto}
.switches{gap:2px;border-radius:10px;background:#eef2ef;padding:3px}
.switches a{font-size:13px;padding:6px 12px;text-decoration:none;color:#465c56;white-space:nowrap;border-radius:7px;font-weight:530}
.switches a:hover{background:#e0e9e4}
.switches [aria-current]{background:white;color:#115e49;box-shadow:0 1px 4px #0f302321}
.hero-usage,.usage-facts,.composition,.insights .tools+.usage-scroll,.source-note{border-top:1px solid var(--line)}
.hero-usage{display:grid;grid-template-columns:minmax(265px,29%) 1fr;gap:5%;padding:30px var(--pad) 26px}
.hero-usage>div{min-width:0}.hero-usage strong{font-size:clamp(32px,4vw,50px);line-height:1.15;letter-spacing:-.05em;margin:6px 0}
.hero-usage p{margin-bottom:20px;color:var(--tone)}
.hero-usage small,.composition span{font-size:13px;color:var(--tone)}
.model-line{padding:13px 0;border-top:1px solid var(--line);display:grid;grid-template-columns:1fr auto;gap:4px}
.model-line small{grid-column:1/-1;padding-left:18px}
.model-line b{font-size:14px;gap:8px;overflow-wrap:anywhere}
.plot{display:grid;grid-template-columns:max-content 1fr;column-gap:12px;margin:16px 5px 0 0;font-size:11px;color:var(--tone)}
.plot svg{width:100%;height:228px;overflow:visible}
.ylabels,.xlabels,.composition>div{display:flex;justify-content:space-between}
.ylabels{flex-direction:column;text-align:right;padding:8px 0 3px}
.xlabels{grid-column:2;gap:4px;white-space:nowrap}
.blank-chart{display:grid;place-items:center;min-height:218px;color:var(--tone);background:var(--faint);border-radius:10px;margin-top:18px}
.usage-facts{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));padding:22px var(--pad);gap:12px}
.usage-facts b{display:block;font-size:clamp(18px,2vw,25px);letter-spacing:-.04em;margin:4px 0;overflow-wrap:anywhere}
.usage-facts>div+div{border-left:1px solid var(--line);padding-left:clamp(10px,2vw,24px)}
.composition{padding:23px var(--pad);border-bottom:1px solid var(--line)}
.composition>svg{display:block;margin:14px 0;border-radius:5px}
.composition>div{flex-wrap:wrap;gap:8px 24px;justify-content:flex-start}
.composition span{gap:7px}.composition b{color:var(--fg)}
.usage-scroll{overflow:auto;max-height:460px}
.usage-scroll table{width:100%;border-spacing:0;font-size:14px;text-align:right;white-space:nowrap}
.usage-scroll td,.usage-scroll th{padding:15px 14px;border-bottom:1px solid #e9eeea}
.usage-scroll th{font-weight:550;text-align:left;padding-left:var(--pad)}
.usage-scroll thead th{position:sticky;top:0;background:var(--faint);font-size:12px;color:var(--tone);padding:10px 14px}
.usage-scroll thead th:first-child{padding-left:var(--pad)}
.usage-scroll thead th:not(:first-child){text-align:right}
.usage-scroll tr>:last-child{padding-right:var(--pad)}

.usage-scroll svg{margin-right:9px}
.source-note,.insights p.warning{padding:16px var(--pad);line-height:1.7}
@media(max-width:970px){.usage-facts{grid-template-columns:repeat(3,1fr);gap:18px}.usage-facts>div+div{padding:0;border:0}.hero-usage{gap:24px}.tools h2{width:100%}}
@media(max-width:720px){.hero-usage{grid-template-columns:1fr;padding-top:20px}.usage-facts{grid-template-columns:1fr 1fr}.switches a{padding:6px 8px;font-size:12px;justify-content:center}.tools .switches{flex:1 1 auto}.switches a{flex:1}.hero-usage strong{font-size:39px}.plot svg{height:166px}.plot{column-gap:7px;font-size:10px}.xlabels span:nth-child(even){display:none}.usage-scroll th{position:sticky;left:0;background:white;box-shadow:1px 0 var(--line);font-size:12px}.usage-scroll thead th:first-child{z-index:1}.usage-scroll td{font-size:13px}.insights .tools{gap:8px}.insights .tools:first-child .switches{flex-basis:100%}.composition>div{gap:8px 14px}}
@media(max-width:380px){.switches a{font-size:11px;padding:6px 4px}.insights{--pad:12px}}
.insights{--sol:#08745e;--astra:#7957c4;--other:#b15c27}
.model-line a,.reset-model{color:inherit;text-decoration:none}
.model-line a:hover,.reset-model:hover{text-decoration:underline}
.reset-model{display:inline-block;background:var(--faint);border-radius:6px;padding:5px 10px;margin-bottom:16px;font-size:13px}
.usage-facts{background:var(--faint)}
.usage-scroll tr:hover,.usage-scroll tr:hover th{background:var(--faint)}
.usage-scroll td,.usage-scroll th{border-color:var(--line)}
@media(prefers-color-scheme:dark){
.insights{--sol:#72debb;--astra:#b9a2ff;--other:#f7b572}
.switches{background:#0e201e}.switches a{color:#b6cac4}.switches a:hover{background:#263c39}.switches [aria-current]{color:#fff;background:#31574c}
.usage-scroll tbody th{background:#182a29}
}

nav{flex-wrap:wrap}
.session{margin:0 0 16px}.session button{background:#135e4c;color:white;padding:11px 16px;border-radius:8px;border:0;cursor:pointer;white-space:nowrap;font:inherit}.session button:disabled{opacity:.55;cursor:default}.session .run-row{padding:0;border:0}.session .details{grid-template-columns:1fr}.session .run-row p{margin:0}
@media(max-width:600px){.session .run-row{align-items:start;flex-direction:column}.session .details{padding:14px}}
.session summary,.actions summary{padding:14px 22px;flex-wrap:wrap}.session summary small{margin-left:auto}.session a{color:inherit}.session[open]{border-color:#c68c56}.session .details{display:block}.session .details p{margin-bottom:8px}
.code{font-size:12px;font-weight:650;letter-spacing:.03em}
.wrap{max-width:1320px;width:min(1320px,100% - 2 * var(--space))}
.report-head,.rate,.model-use,.filters,.files .wide:last-child,.edit{display:flex;align-items:center;gap:14px}
.report-head{margin:22px 0 14px;flex-wrap:wrap}.report-head a{margin-left:auto}
a,.edit,.code{color:var(--green);text-decoration:none;font-weight:600}a:hover{text-decoration:underline}
.scorecards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.scorecards section,.models{padding:18px 22px}
.scorecards h3,.models h3{font-size:15px;margin:0 0 12px}
.scorecards b{font-size:32px;letter-spacing:-.045em;line-height:1.3}
.scorecards section>small:last-child{margin-top:10px}
.rate svg{width:64px;transform:rotate(-90deg);fill:none;stroke:var(--line);stroke-width:4}.rate circle+circle{stroke:#9b80ee}
.histogram{display:flex;gap:3px;margin:7px 0}.histogram svg{min-width:0;width:100%;height:48px;fill:#31be9f}.histogram svg:hover{outline:1px solid var(--tone)}
.key:before,.key span:before{content:"";display:inline-block;width:7px;height:7px;border-radius:2px;background:#31be9f;margin-right:4px}.key span:before{background:#a58af5;margin-left:6px}
.models{display:grid;grid-template-columns:140px 1fr;align-items:center;margin:15px 0 22px;gap:12px}.models h3{margin:0;grid-row:1/span 1}.model-use{grid-column:2;display:grid;grid-template-columns:1.6fr 1fr 1.5fr 1fr 1.8fr;font-size:13px}.model-use strong{margin:0}.model-use progress{width:100%;accent-color:#37bd9c;height:10px}
.files .heading{flex-wrap:wrap}.files summary{display:grid;grid-template-columns:90px minmax(0,1fr) 130px 110px 78px;gap:12px;overflow-wrap:anywhere;padding:16px 22px}
.files summary b{font-size:15px}.files summary small{margin-top:4px}.files .badge{justify-self:start}
.files .details{display:block;padding:20px 24px}.files .details p{max-width:85ch}.files .edit{justify-content:end;gap:5px}
.filters{padding:14px 22px;background:var(--faint);flex-wrap:wrap}.filters input{flex:1 1 200px}.filters output{color:var(--tone);font-size:13px}
.files :is(input,textarea,select){min-width:0;max-width:100%;color:var(--fg);background:var(--surface);border:1px solid var(--line);padding:10px 12px;border-radius:8px;font:inherit;font-size:14px}
.files form{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line);align-items:end}
.files label{font-size:13px;font-weight:600;min-width:0}.files form :is(input,select,textarea){width:100%;margin-top:6px;font-weight:400}.wide{grid-column:1/-1;flex-wrap:wrap}
.files button{border:0;border-radius:8px;padding:11px 18px;background:#196653;color:white;cursor:pointer;font:inherit;font-weight:600}
:root{--surface:white}
@media(prefers-color-scheme:dark){
:root{--surface:#151c26;--fg:#e7edf5;--line:#2b3747;--tone:#a9b9ca;--faint:#1c2634;--green:#60dabe;background:#0d121a}
header,.panel{background:var(--surface)}.details{background:#111922}details[open]>summary,summary:hover{background:var(--faint)}
.badge.good{background:#153b35;color:#65dfbf}.badge.off{background:#233041;color:#c3d0df}.badge.waiting{background:#48331d;color:#ffc272}.badge.action{background:#492732;color:#ffadb7}
p{color:#c5d2e1}.files button{background:#5bdbbb;color:#10231f}
}
@media(max-width:840px){.scorecards{grid-template-columns:1fr 1fr;gap:10px}.scorecards section:last-child{grid-column:1/-1}.models{display:block}.model-use{margin-top:10px;grid-template-columns:1.5fr 1fr 1.5fr 1fr}.model-use progress{display:none}.files summary{grid-template-columns:1fr auto auto}.files summary span:nth-child(2){grid-column:1/-1;grid-row:2}.files summary>small{grid-row:3;grid-column:1/-1}.files form{grid-template-columns:1fr}}
@media(max-width:550px){.scorecards section,.models,.files summary,.filters,.files .details{padding:14px}.scorecards b{font-size:23px}.rate svg{width:38px}.rate{gap:7px}.model-use{grid-template-columns:1fr auto;gap:3px}.report-head{gap:5px}.report-head small{order:3;width:100%}.filters{gap:6px}.filters input{flex-basis:100%}.filters select{flex:1;width:40%}.files :is(input,textarea,select){font-size:16px}.histogram{gap:3%}}

.ribbon,.efficiency,.mini-facts{display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}
.ribbon a,.efficiency a{padding:14px 18px;display:block;font-size:13px;color:var(--tone);font-weight:500}
.ribbon a+a,.efficiency a+a{border-left:1px solid var(--line)}
.ribbon a:hover,.efficiency a:hover,.module-share:hover{background:var(--faint);text-decoration:none}
.ribbon b,.efficiency b,.mini-facts b{display:block;font-size:24px;color:var(--fg);letter-spacing:-.03em}
.ribbon small{display:inline;font-size:15px}
.attention-link{display:block;margin:12px 0}.ribbon+.alert{margin:12px 0;padding:12px 18px}.alert h2{font-size:16px}
.performance .report-head{margin-bottom:6px}.performance .asof{margin:0 0 13px}
.efficiency{grid-template-columns:1fr 1fr 1.35fr 1fr;margin-top:14px}.efficiency b{font-size:20px;margin:4px 0;overflow-wrap:anywhere}
.distribution{margin-bottom:20px;align-items:stretch}.distribution section{padding:18px 22px}.distribution h3{font-size:16px;margin:0 0 4px}
.segments{height:10px;width:100%;border-radius:3px}.seg0{--c:#31be9f}.seg1{--c:#9980e9}.seg2{--c:#639ff1}.seg3{--c:#e7a951}.segments rect[class]{fill:var(--c)}
.legend,.destinations{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:13px;color:var(--tone);padding-bottom:14px}.legend i{display:inline-block;background:var(--c);height:9px;width:9px;border-radius:3px;margin-right:6px}.legend b,.destinations b{color:var(--fg);margin-left:4px}
.module-share{display:grid;grid-template-columns:80px 1fr 112px;gap:15px;align-items:center;border-top:1px solid var(--line);padding:12px 0;font-size:13px}
.module-share span{text-align:right;color:var(--fg);font-weight:500}
.destinations{padding:12px 0;border-top:1px solid var(--line)}
.mini-facts{grid-template-columns:repeat(3,1fr);gap:12px;font-size:12px;color:var(--tone);margin:14px 0}.sync{border-top:1px solid var(--line);padding-top:15px}.sync p{margin-top:8px;font-size:13px}.sync h3{display:flex;justify-content:space-between}
.files .file-group>summary,.files .more-files>summary{display:flex;min-height:44px;padding:12px 22px;background:var(--faint)}.files .file-group>summary .arrow,.files .more-files>summary .arrow{margin-left:auto}
.files .more-files>summary{color:var(--green);font-weight:600}.files details:not([open])>summary .arrow{transform:none}
@media(max-width:800px){.ribbon{grid-template-columns:repeat(3,1fr)}.efficiency{grid-template-columns:repeat(2,1fr)}.ribbon a,.efficiency a{padding:12px}.efficiency b{font-size:17px}.ribbon a:nth-child(n+4),.efficiency a:nth-child(n+3){border-top:1px solid var(--line)}.distribution section{padding:15px}.module-share{grid-template-columns:67px 1fr 100px;gap:8px}.performance fieldset{order:3}.report-head{gap:10px}.ribbon a{font-size:12px}}

:root{font-size:13px}
header .wrap{min-height:56px}h1{font-size:18px}h2{font-size:16px}nav{margin:0 0 14px}nav a{font-size:13px;padding:10px 2px}
.panel{border-radius:12px;box-shadow:0 2px 5px #00000006}
.heading,.files .heading{min-height:44px;padding:9px 16px}
.pulse{display:grid;grid-template-columns:1.15fr 1fr .7fr;gap:12px;margin:14px 0}
.pulse>*{min-width:0}.pulse p{padding:12px}.pulse .details p{padding:0}
.entry{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding:9px 14px;min-height:57px;color:var(--fg);font-size:13px}
.latest .entry{border-top:1px solid var(--line)}.entry:hover{background:var(--faint);text-decoration:none}
.entry b,.entry small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.entry small{font-size:11px;margin-top:2px}
.gallery .entry{grid-template-columns:auto minmax(0,1fr) auto auto;gap:8px}
.glyph{display:grid;place-items:center;background:color-mix(in srgb,var(--accent,#639ff1) 14%,transparent);color:var(--accent,#487edc);width:30px;height:30px;border-radius:9px}
.gallery,.ribbon a:nth-child(3){--accent:#a384f1}.ribbon a:nth-child(3n+1){--accent:#26b69a}.ribbon a:last-child{--accent:#e7a951}
.ribbon a{display:grid;grid-template-columns:auto 1fr;column-gap:12px;align-items:center;font-size:12px;padding:12px 16px}.ribbon .glyph{grid-row:span 2;width:34px;height:34px}
.ribbon b{font-size:21px;line-height:1.2}.ribbon small{font-size:13px}.efficiency b{font-size:17px}
.breakdown>small{padding:0 16px 6px}.volume{display:grid;grid-template-columns:58px 1fr 42px;gap:6px;align-items:center;margin:7px 16px;color:var(--tone);font-size:11px}
.volume svg{height:7px;width:100%;background:var(--faint);border-radius:3px;fill:#e7a951}.volume rect+rect{fill:#a384f1}.volume b{text-align:right;color:var(--fg)}
.breakdown .heading:not(:first-child){border-top:1px solid var(--line);margin-top:14px}
.breakdown>div:not(.volume,.heading){display:flex;justify-content:space-between;padding:6px 16px;gap:6px;font-size:12px;flex-wrap:wrap}
.breakdown>div:last-child{padding-bottom:14px}
.badge{font-size:11px;padding:4px 7px;border-radius:6px}.files summary b{font-size:13px}.files summary,.files .file-group>summary,.files .more-files>summary{padding:10px 16px;min-height:44px}
.files details:has(>.details:target){box-shadow:inset 3px 0 var(--green)}.files details:has(>.details:target)>summary{border-left:3px solid var(--green)}
.scorecards{gap:12px}.scorecards section,.models,.efficiency a{padding:12px 16px}.scorecards b{font-size:27px}.scorecards h3,.models h3{font-size:14px}.scorecards section>small:last-child{margin-top:6px}.scorecards .segments,.efficiency .segments{display:block;height:5px;margin:6px 0}
.report-head{margin:14px 0 8px}.models,.efficiency{margin:10px 0}.ribbon+.alert,.alert{margin:9px 0;padding:9px 14px;border-radius:9px}.alert:not(.warning)>div>div{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.alert h2{font-size:13px}.alert p{font-size:12px}.alert svg{width:17px;height:17px}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--surface:#151c27;--faint:#202b3c;--line:#293547;--tone:#a4b4ca;background:#0c111b}fieldset{background:var(--faint)}fieldset label span{color:var(--tone)}fieldset :checked+span{background:#344359;color:white}.alert:not(.warning){background:transparent;border:0;color:var(--green)}.glyph{color:var(--accent,#80b5ff)}}
@media(max-width:1100px){.pulse{grid-template-columns:repeat(2,minmax(0,1fr))}.breakdown{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center}.breakdown .heading{grid-column:1/-1}.breakdown>small{grid-column:1/-1}.ribbon a{padding:10px;column-gap:7px}}
@media(max-width:850px){.pulse{grid-template-columns:minmax(0,1fr)}.ribbon .glyph{display:none}.ribbon a{display:block}.breakdown{grid-template-columns:1fr 1fr}}
@media(max-width:600px){header small{position:static;order:3;width:100%;margin-bottom:6px}header .wrap{flex-wrap:wrap;padding-top:6px}.breakdown{display:block}.pulse .entry{padding:10px;gap:6px}.entry b{white-space:normal;overflow-wrap:anywhere}.entry .glyph{display:none}.entry{grid-template-columns:minmax(0,1fr) auto}.gallery .entry{grid-template-columns:minmax(0,1fr) auto auto}.scorecards section{padding:10px}.scorecards b{font-size:21px}.scorecards h3{font-size:13px}.efficiency a{padding:10px}.efficiency b{font-size:15px}.ribbon a{padding:9px;font-size:11px}.histogram{gap:2px}}

.term,.module-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;margin:12px 0}
.term .heading,.module .heading{min-height:40px;padding:10px 16px 6px}.term .heading a,.module .heading a{font-size:12px}
.shortcuts,.counts,.coverage,.no-date{display:flex;flex-wrap:wrap;gap:7px;padding:5px 16px}
.shortcuts a{padding:5px 10px;font-size:12px;background:var(--faint);border-radius:6px;color:var(--fg);border:1px solid var(--line)}.shortcuts a:hover{color:var(--green);border-color:currentColor;text-decoration:none}
.counts,.coverage{font-size:12px;color:var(--tone);padding-bottom:12px;gap:16px}
.exam{display:grid;grid-template-columns:1fr auto;gap:3px 8px;align-items:center;padding:9px 16px;color:var(--fg);overflow-wrap:anywhere;border-top:1px solid var(--line)}.exam .badge{grid-column:2;grid-row:1/span 2}.exam:hover{background:var(--faint)}
.module-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.module{padding:0 16px 10px;scroll-margin:12px;overflow-wrap:anywhere}
.module .heading{padding-inline:0;color:var(--green)}.term details:target,.module:target{border-color:var(--green);box-shadow:0 0 0 2px var(--green)}
.module h3{margin:0 0 15px;font-size:15px}.module .segments{background:var(--faint);height:7px;display:block;margin-bottom:9px}
.module .legend{gap:6px 12px;font-size:12px}.module small{margin-bottom:10px}
.module-line,.module summary{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 0;min-height:38px;font-size:12px}
.module-line{border-top:1px solid var(--line)}.module-line b{text-align:right}.module-line span:first-child{color:var(--tone)}
@media(max-width:1080px){.module-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:780px){.term,.module-grid{grid-template-columns:minmax(0,1fr)}.term summary{padding:10px 14px;gap:8px;font-size:12px}.term .heading{flex-wrap:wrap}nav{gap:6px 16px}}

#cadence{border:1px solid var(--line);background:var(--faint);color:var(--tone);padding:6px 9px;border-radius:7px;font:inherit;font-size:11px;cursor:pointer}
#cadence[aria-pressed=true]{color:var(--green)}
.academic.term{grid-template-columns:1.5fr 1fr 1fr;align-items:stretch}
.todo{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:10px;color:var(--fg);font-size:13px;padding:11px 16px;border-top:1px solid var(--line);overflow-wrap:anywhere}
.todo:hover,.archive tr:hover,.queue details:target{background:var(--faint)}
.academic .todo{font-size:12px;padding:7px 14px}.academic .coverage{padding-top:8px}
.queue{margin-bottom:14px}.queue summary{min-height:48px;padding:11px 16px;font-size:13px}
.queue .heading{flex-wrap:wrap}.queue .coverage{padding:12px 16px}
.workweek{display:flex;overflow-x:auto;gap:10px;padding:12px 16px 20px;color:var(--tone);font-size:11px}
.workweek>div{flex:1 0 35px;text-align:center}.workweek b{color:var(--fg)}
.workweek svg{display:block;width:100%;height:70px;fill:var(--faint);margin:5px 0}.workweek rect+rect{fill:#38bf9f}.archive .workweek rect+rect{fill:#9980e9}
.table-scroll{overflow-x:auto}.archive table{width:100%;border-collapse:collapse;text-align:right;font-size:13px}
.archive :is(th,td){padding:10px 16px;border-top:1px solid var(--line);white-space:nowrap}.archive th:first-child{text-align:left}.archive thead{color:var(--tone);font-size:12px}
@media(max-width:1080px){.academic.term{grid-template-columns:1fr 1fr}.academic.term section:first-child{grid-column:1/-1}}
@media(max-width:780px){.academic.term{grid-template-columns:minmax(0,1fr)}.layout>*{min-width:0}.workweek{gap:5px;padding-inline:9px}.workweek>div{min-width:0;flex-basis:30px}.todo{padding:10px;gap:6px}header small{order:4}#cadence{margin-left:auto}header .wrap{flex-wrap:wrap}}
`;
