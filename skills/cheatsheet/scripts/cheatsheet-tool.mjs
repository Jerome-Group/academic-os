#!/usr/bin/env node
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);

// src/cheatsheet/cli.ts
import { execFile as execFile5 } from "node:child_process";
import { readFile as readFile12 } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify as promisify5 } from "node:util";

// src/checksum.ts
import { createHash } from "node:crypto";
function sha256(contents) {
  return createHash("sha256").update(contents, "utf8").digest("hex");
}
function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// src/cheatsheet/canonical-content.ts
var canonicalContentCommands = `
SheetSetup SheetMapItem SheetPageRef SheetMap MajorBlock SourceBlock Topic
NamedDefinition NamedResult Statement FormalStatement TaggedStatement HighlightedStatement
PassageHighlight HighlightTag Example Exercise SourceItemRef SourceRef ConceptRef
Proof ProofStep Hypothesis Method KeyTerm Pitfall Result Conclusion KeyFormula Worked
Question QuestionPart Caution Counterexample Correction KeepBlock ContinueBlock ContinueInline
Continuation Identity Alternative CompactTable Assumption label ref pageref eqref
begin end par text textbf textit emph mathrm mathbf mathit mathsf mathtt mathbb mathcal mathfrak
operatorname operatornamewithlimits boldsymbol frac dfrac tfrac cfrac binom dbinom tbinom
sqrt left right middle big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr
sum prod coprod int iint iiint iiiint oint lim limsup liminf sup inf max min arg det dim gcd
sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth exp log ln lg
alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu
xi omicron pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega
Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega
infty partial nabla ell hbar imath jmath wp Re Im aleph emptyset varnothing
forall exists nexists neg land lor wedge vee bigwedge bigvee implies impliedby iff
in notin ni subset supset subseteq supseteq subsetneq supsetneq setminus smallsetminus
cup cap bigcup bigcap sqcup sqcap bigsqcup uplus times cdot cdots ldots vdots ddots
pm mp div ast star circ bullet oplus otimes odot bigoplus bigotimes
le leq ge geq ne neq equiv sim simeq approx cong propto ll gg prec succ preceq succeq
perp parallel mid nmid models vdash dashv top bot angle triangle square Box diamond
rightarrow leftarrow leftrightarrow Rightarrow Leftarrow Leftrightarrow mapsto to gets
longrightarrow longleftarrow longleftrightarrow Longrightarrow Longleftarrow Longleftrightarrow
hookrightarrow hookleftarrow uparrow downarrow updownarrow nearrow searrow nwarrow swarrow
langle rangle lceil rceil lfloor rfloor lvert rvert lVert rVert vert Vert
bar overline vec hat widehat tilde widetilde dot ddot check breve acute grave
underbrace overbrace overset underset stackrel substack mod bmod pmod pod
quad qquad enspace space strut phantom vphantom hphantom
`.trim().split(/\s+/u);
var canonicalContentEnvironments = [
  "aligned",
  "alignedat",
  "gathered",
  "cases",
  "matrix",
  "pmatrix",
  "bmatrix",
  "Bmatrix",
  "vmatrix",
  "Vmatrix",
  "smallmatrix",
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
  "split"
];
var canonicalHighlightRoles = [
  "theorem",
  "lemma",
  "proposition",
  "corollary",
  "remark",
  "example",
  "exercise",
  "term",
  "test",
  "paper",
  "method",
  "check",
  "answer"
];
var highlightRoles = new Set(canonicalHighlightRoles);
var roleCommands = /* @__PURE__ */ new Set([
  "NamedResult",
  "TaggedStatement",
  "HighlightedStatement",
  "PassageHighlight",
  "HighlightTag"
]);
var positionEnvironments = /* @__PURE__ */ new Set(["aligned", "alignedat", "gathered"]);
var commands = new Set(canonicalContentCommands);
var canonicalDenseCommands = [
  "SectionGroup",
  "SheetPageGuides",
  "SheetColumnBreak",
  "SheetPageBreak"
];
var finalsCommands = new Set(canonicalDenseCommands);
var canonicalSectionGroups = [
  "foundations",
  "methods",
  "applications",
  "review"
];
var sectionGroups = new Set(canonicalSectionGroups);
var displayCommands = /* @__PURE__ */ new Set(["dfrac", "dbinom", "displaystyle"]);
var displayEnvironments = /^(?:equation|align|gather)\*?$/u;
var environments = new Set(canonicalContentEnvironments);
var symbols = /* @__PURE__ */ new Set([
  "\\",
  "%",
  "&",
  "_",
  "#",
  "$",
  "{",
  "}",
  ",",
  ";",
  ":",
  "!",
  " ",
  "	",
  "\n",
  "\r",
  "|",
  ".",
  "[",
  "]"
]);
function afterTrivia(body, start) {
  let index = start;
  while (index < body.length) {
    if (/\s/u.test(body[index] ?? "")) index++;
    else if (body[index] === "%") {
      const newline = body.indexOf("\n", index);
      index = newline === -1 ? body.length : newline + 1;
    } else break;
  }
  return index;
}
function assertCanonicalCheatsheetContent(body, layout) {
  if (body.includes("^^"))
    throw new Error("Canonical content rejects TeX character-code rewriting.");
  let hasSourceSection = false;
  const finals = layout !== "standard";
  const inline = layout === "inline-finals";
  let groupDepth = 0;
  for (let index = 0; index < body.length; index++) {
    const character = body[index];
    if (character === "%") {
      const newline = body.indexOf("\n", index);
      if (newline === -1) break;
      index = newline;
      continue;
    }
    if (character === "{") groupDepth++;
    if (character === "}") groupDepth--;
    if (inline && character === "$" && body[index + 1] === "$")
      throw new Error("Canonical dense mathematics uses inline sizing.");
    if (character !== "\\") continue;
    const start = ++index;
    while (/[A-Za-z]/u.test(body[index] ?? "")) index++;
    if (index === start) {
      const symbol = body[index];
      if (symbol === void 0 || !symbols.has(symbol))
        throw new Error(
          "Canonical content contains an unsupported control symbol."
        );
      if (symbol === "\\" && body[afterTrivia(body, index + 1)] === "[")
        throw new Error("Canonical content rejects custom line-break spacing.");
      if (inline && (symbol === "[" || symbol === "]"))
        throw new Error("Canonical dense mathematics uses inline sizing.");
      continue;
    }
    const command2 = body.slice(start, index);
    if (inline && displayCommands.has(command2))
      throw new Error("Canonical dense mathematics uses inline sizing.");
    if (!commands.has(command2) && !(finals && finalsCommands.has(command2)))
      throw new Error(
        `Canonical content does not support \\${command2}; use the fixed semantic interface.`
      );
    if (finals && groupDepth === 0 && (command2 === "SourceBlock" || command2 === "MajorBlock"))
      hasSourceSection = true;
    if (finals && command2 === "Topic" && (!hasSourceSection || groupDepth !== 0))
      throw new Error(
        "Canonical dense topics must begin inside a source section."
      );
    if (roleCommands.has(command2)) {
      const role = /^\{([a-z]+)\}/u.exec(
        body.slice(afterTrivia(body, index))
      )?.[1];
      if (role === void 0 || !highlightRoles.has(role))
        throw new Error(
          "Canonical semantic highlights require one literal enumerated palette role."
        );
    }
    if (command2 === "SectionGroup") {
      const group = /^\{([a-z]+)\}/u.exec(
        body.slice(afterTrivia(body, index))
      )?.[1];
      if (group === void 0 || !sectionGroups.has(group))
        throw new Error(
          "Canonical section bars require a fixed section group."
        );
    }
    if (command2 === "SheetPageGuides" && !/^\{[1-9][0-9]?\}/u.test(body.slice(afterTrivia(body, index))))
      throw new Error("Canonical column guides need a literal page number.");
    if (command2 === "begin" || command2 === "end") {
      const environment = /^\s*\{([A-Za-z*]+)\}/u.exec(body.slice(index));
      if (environment?.[1] === void 0 || !environments.has(environment[1]))
        throw new Error(
          "Canonical content contains an unsupported environment."
        );
      if (inline && displayEnvironments.test(environment[1]))
        throw new Error("Canonical dense mathematics uses inline sizing.");
      if (command2 === "begin") {
        const remainder = body.slice(
          afterTrivia(body, index + environment[0].length)
        );
        if (remainder.startsWith("[") && (!positionEnvironments.has(environment[1]) || !/^\[[tcb]\]/u.test(remainder)))
          throw new Error(
            "Canonical math environments permit only literal t, c or b positioning where supported."
          );
      }
    }
    index--;
  }
  if (finals && !hasSourceSection)
    throw new Error("Canonical dense content needs a source section.");
}

// src/cheatsheet/canonical-assets.ts
var canonicalTemplateAssets = {
  "identity": {
    "id": "academic-os-cheatsheet/3",
    "sha256": "0cd293753b5d5320063e01c1dd5812f955576aee8c780fde51454dbd091c8067"
  },
  "mathematics-cheatsheet-authoring": "\\documentclass[a4paper]{article}\n% ACADEMIC-OS-CANONICAL-TEMPLATE {{LOCK}} {{MODE}}\n\\newcommand{\\SheetLayout}{{{MODE}}}\n{{LOGO}}\n{{PREAMBLE}}\n\\begin{document}\n\\SheetSetup{title={Assessment cheatsheet}}\n\\begin{CheatSheet}\n% ACADEMIC-OS-CONTENT-BEGIN\n{{CONTENT}}\n% ACADEMIC-OS-CONTENT-END\n\\end{CheatSheet}\n\\end{document}\n",
  "mathematics-cheatsheet-finals": "\\renewcommand{\\SheetLeftMargin}{1.6mm}\n\\renewcommand{\\SheetRightMargin}{1.6mm}\n\\renewcommand{\\SheetTopMargin}{4.9mm}\n\\renewcommand{\\SheetBottomMargin}{4.6mm}\n\\renewcommand{\\SheetBodyLeading}{3.75}\n\\geometry{left=\\SheetLeftMargin,right=\\SheetRightMargin,top=\\SheetTopMargin,bottom=\\SheetBottomMargin}\n\\setlength{\\topskip}{4pt}\n\\setlength{\\columnsep}{.65mm}\n\\setlength{\\columnseprule}{.12pt}\n\\definecolor{SheetSectionfoundations}{HTML}{204F7D}\n\\definecolor{SheetSectionmethods}{HTML}{006058}\n\\definecolor{SheetSectionapplications}{HTML}{425A37}\n\\definecolor{SheetSectionreview}{HTML}{513967}\n\\definecolor{SheetHighlightterm}{HTML}{FFD378}\n\\definecolor{SheetHighlighttheorem}{HTML}{A7CEFA}\n\\definecolor{SheetHighlightlemma}{HTML}{CDBAFA}\n\\definecolor{SheetHighlightexercise}{HTML}{92E5B5}\n\\definecolor{SheetHighlightexample}{HTML}{BDE7EE}\n\\definecolor{SheetHighlighttest}{HTML}{CCD9FB}\n\\definecolor{SheetHighlightproposition}{HTML}{F8C0A7}\n\\definecolor{SheetHighlightcorollary}{HTML}{D7E9A8}\n\\definecolor{SheetHighlightremark}{HTML}{DEE3EB}\n\\definecolor{SheetHighlightpaper}{HTML}{781742}\n\\definecolor{SheetHighlightmethod}{HTML}{A0E4D3}\n\\definecolor{SheetHighlightcheck}{HTML}{FFD09B}\n\\definecolor{SheetHighlightanswer}{HTML}{F0B7D9}\n\\definecolor{SheetInkterm}{HTML}{453200}\n\\definecolor{SheetInktheorem}{HTML}{15335C}\n\\definecolor{SheetInklemma}{HTML}{3D1B58}\n\\definecolor{SheetInkexercise}{HTML}{003B29}\n\\definecolor{SheetInkmethod}{HTML}{00362D}\n\\definecolor{SheetInkcheck}{HTML}{4D2600}\n\\definecolor{SheetInkanswer}{HTML}{4F1643}\n\\colorlet{SheetInkpaper}{white}\n\n\\makeatletter\n\\newcommand{\\sheet@sectionink}{SheetSectionfoundations}\n\\newcommand{\\SectionGroup}[1]{\\def\\sheet@sectionink{SheetSection#1}}\n\\newcommand{\\sheet@sectionbar}[1]{%\n  \\par\\SheetNeedspace{9pt}\\vspace{.3pt}\\noindent\n  {\\setlength{\\fboxsep}{.35pt}\\colorbox{\\sheet@sectionink}{%\n    \\parbox{\\dimexpr\\linewidth-2\\fboxsep\\relax}{\\color{white}\\sffamily\\bfseries\\SheetBodyFont #1}}}%\n  \\par\\nobreak\\vspace{.2pt}%\n}\n\\renewcommand{\\Topic}[2][]{%\n  \\par\\phantomsection\\if\\relax\\detokenize{#1}\\relax\\else\\hypertarget{topic:#1}{}\\fi\n  \\sheet@sectionbar{\\if\\relax\\detokenize{#1}\\relax\\else #1\\enspace\\fi #2}%\n}\n\\renewcommand{\\MajorBlock}[2]{%\n  \\hypertarget{source:#1}{}\\Topic[#1]{#2}%\n}\n\\renewcommand{\\SourceBlock}[2]{%\n  \\par\\hypertarget{source:#1}{}\\hypertarget{topic:#1}{}\\sheet@sectionbar{#2}%\n}\n\\renewcommand{\\KeepBlock}[1]{\\SheetItemStart\\begingroup#1\\endgroup}\n\\renewcommand{\\PassageHighlight}[2]{\\SheetItemStart\\HighlightTag{#1}{#2}}\n\\renewcommand{\\HighlightedStatement}[4]{\\TaggedStatement{#1}{#2}{#3}{#4}}\n\\RenewDocumentCommand{\\FormalStatement}{s m m m m +m}{%\n  \\SheetItemStart\\SheetRunIn{#2 #3}\\ \\SourceRef{#4}%\n  \\if\\relax\\detokenize{#5}\\relax.\\else\\ (\\textbf{#5}).\\fi\\ #6%\n}\n\\renewcommand{\\Example}[2]{\\SheetItemStart\\phantomsection\\HighlightTag{example}{Eg. #1.}\\ #2}\n\\renewcommand{\\Exercise}[2]{\\SheetItemStart\\phantomsection\\HighlightTag{exercise}{Ex. #1.}\\ #2}\n\\renewcommand{\\Identity}[2]{\\SheetItemStart\\HighlightTag{remark}{#1:}\\ $#2$}\n\\renewcommand{\\Assumption}[1]{\\SheetItemStart\\textbf{Assumption.}\\ #1}\n\\renewcommand{\\Alternative}[2]{\\SheetItemStart\\textbf{Alt. (#1).}\\ #2}\n\\renewcommand{\\Caution}[1]{\\SheetItemStart\\textbf{Caution.}\\ #1}\n\\renewcommand{\\Continuation}[1]{\\SheetItemStart\\textbf{#1 continued.}\\ }\n\\renewcommand{\\ContinueBlock}[1]{\\SheetItemStart\\textbf{[#1 cont.]}\\ }\n\\renewcommand{\\Question}[3]{\\SheetItemStart\\QuestionBadge{Q#1}\\ \\SourceRef{#2}\\ #3}\n\\renewcommand{\\Method}[1]{\\HighlightTag{method}{\\boldmath #1}}\n\\renewcommand{\\Result}[1]{\\HighlightTag{answer}{\\boldmath #1}}\n\n\\newcommand{\\SheetFinalLegend}{%\n  \\HighlightTag{term}{Definition}\\,\\HighlightTag{theorem}{Theorem}\\,%\n  \\HighlightTag{proposition}{Proposition}\\,\\HighlightTag{corollary}{Corollary}\\,%\n  \\HighlightTag{lemma}{Lemma}\\,\\HighlightTag{remark}{Remark / formula}\\,%\n  \\HighlightTag{example}{Example}\\,\\HighlightTag{exercise}{Tutorial / exercise}\\,%\n  \\HighlightTag{paper}{Past final}\\,\\HighlightTag{test}{Past test}\\,%\n  \\HighlightTag{method}{Proof move}\\,\\HighlightTag{check}{Check}\\,\\HighlightTag{answer}{Answer}%\n}\n\\newsavebox{\\sheet@guidebox}\n\\newdimen\\sheet@columnwidth\n\\newcommand{\\sheet@checkfurnitureheight}[2]{%\n  \\ifdim\\ht\\sheet@guidebox>#1\\relax\n    \\PackageError{academic-os-cheatsheet}{Page furniture must fit one line}{Use short plain-text cues.}%\n  \\fi\n  \\ifdim\\dp\\sheet@guidebox>#2\\relax\n    \\PackageError{academic-os-cheatsheet}{Page furniture must fit one line}{Use short plain-text cues.}%\n  \\fi\n}\n\\newcommand{\\sheet@guidecell}[1]{%\n  \\sbox{\\sheet@guidebox}{#1}%\n  \\sheet@checkfurnitureheight{3.4pt}{1pt}%\n  \\ifdim\\wd\\sheet@guidebox=0pt\\PackageError{academic-os-cheatsheet}{Empty column guide}{Provide a short entry or continuation cue for each column.}\\fi\n  \\ifdim\\wd\\sheet@guidebox>\\sheet@columnwidth\\PackageError{academic-os-cheatsheet}{Column guide exceeds its column}{Shorten the entry or continuation cue.}\\fi\n  \\hbox to\\sheet@columnwidth{\\usebox{\\sheet@guidebox}\\hfil}%\n}\n\\newcommand{\\sheet@guiderow}[4]{%\n  \\sheet@columnwidth=\\dimexpr(\\textwidth-3\\columnsep)/4\\relax\n  \\hbox to\\textwidth{\\sheet@guidecell{#1}\\hfil\\sheet@guidecell{#2}\\hfil\\sheet@guidecell{#3}\\hfil\\sheet@guidecell{#4}}%\n}\n\\newcommand{\\SheetPageGuides}[9]{%\n  \\ifcsname sheet@entry@#1\\endcsname\n    \\PackageError{academic-os-cheatsheet}{Duplicate column guides for page #1}{Declare one guide row pair for each physical page.}%\n  \\fi\n  \\expandafter\\gdef\\csname sheet@entry@#1\\endcsname{\\sheet@guiderow{#2}{#3}{#4}{#5}}%\n  \\expandafter\\gdef\\csname sheet@exit@#1\\endcsname{\\sheet@guiderow{#6}{#7}{#8}{#9}}%\n}\n\\newcommand{\\sheet@pageguide}[1]{%\n  \\ifcsname sheet@#1@\\number\\value{page}\\endcsname\n    \\csname sheet@#1@\\number\\value{page}\\endcsname\n  \\else\n    \\PackageError{academic-os-cheatsheet}{Missing column guides for page \\thepage}{Add entry and exit cues with \\string\\SheetPageGuides.}%\n  \\fi\n}\n\\newcommand{\\sheet@finalheader}{%\n  \\sffamily\\fontsize{3.45}{3.75}\\selectfont\n  \\sbox{\\sheet@guidebox}{\\hbox to\\textwidth{{\\fontsize{4.2}{4.6}\\selectfont\\bfseries\\sheet@title}\\hfil\n    \\SheetFinalLegend\\hfil\n    \\sheet@logo\\sheet@credit}}%\n  \\sheet@checkfurnitureheight{4.2pt}{1.2pt}\\usebox{\\sheet@guidebox}%\n}\n\\newcommand{\\sheet@finalfooter}{%\n  \\sffamily\\fontsize{3.25}{3.5}\\selectfont\n  \\sbox{\\sheet@guidebox}{\\hbox to\\textwidth{\\sheet@disclaimer\\hfil\\sheet@publisher\\quad\\thepage/\\pageref*{sheet:last-page}}}%\n  \\sheet@checkfurnitureheight{3.4pt}{1pt}\\usebox{\\sheet@guidebox}%\n}\n\\renewcommand{\\SheetFurniture}{%\n  \\ifsheet@furniture\\else\n    \\global\\sheet@furnituretrue\n    \\AddToShipoutPictureFG{%\n      \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{-1.85mm}){\\sheet@finalheader}}%\n      \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{-3.75mm}){%\n        \\sffamily\\bfseries\\fontsize{3.4}{3.6}\\selectfont\\color{SheetNavigation}\\sheet@pageguide{entry}}}%\n      \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{-4.4mm}){\\rule{\\textwidth}{.12pt}}}%\n      \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{4.1mm}){\\rule{\\textwidth}{.12pt}}}%\n      \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{2.75mm}){%\n        \\sffamily\\fontsize{3.4}{3.6}\\selectfont\\color{SheetSectionmethods}\\sheet@pageguide{exit}}}%\n      \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{1.1mm}){\\sheet@finalfooter}}%\n    }%\n  \\fi\n}\n\\makeatother\n\n\\newcommand{\\SheetColumnBreak}{\\columnbreak}\n\\newcommand{\\SheetPageBreak}{\\end{multicols*}\\newpage\\begin{multicols*}{\\SheetColumns}}\n\\renewenvironment{CheatSheet}{%\n  \\SheetFurniture\\normalfont\\SheetBodyFont\n  \\baselineskip=\\SheetBodyLeading pt\\lineskip=.075pt\\lineskiplimit=.1pt\n  \\spaceskip=.61pt plus .46pt minus .15pt\\xspaceskip=.84pt plus .46pt minus .20pt\n  \\setlength{\\abovedisplayskip}{.45pt}\\setlength{\\belowdisplayskip}{.45pt}%\n  \\setlength{\\abovedisplayshortskip}{.2pt}\\setlength{\\belowdisplayshortskip}{.2pt}%\n  \\typeout{CHEATSHEET-BODY-PT=\\SheetBodyPointSize}%\n  \\typeout{CHEATSHEET-COLUMNS=\\SheetColumns}%\n  \\typeout{CHEATSHEET-LAYOUT=\\SheetLayout}%\n  \\ReportMathFonts\n  \\begin{multicols*}{\\SheetColumns}%\n}{\\label{sheet:last-page}\\end{multicols*}}\n",
  "mathematics-cheatsheet-finals-specimen": "\\SheetSetup{title={Mathematics reference},credit={Layout specimen}}\n\\SheetPageGuides{1}{Sets and logic}{Linear algebra}{Calculus}{Real analysis}{Check quantifiers}{Check rank}{Check domains}{Check uniformity}\n\\SheetPageGuides{2}{Probability}{Inference}{Discrete tools}{Algebra}{Check conditioning}{Check support}{Check recurrence}{Check representatives}\n\\SectionGroup{foundations}\n\\SourceBlock{FND-A}{Chapter 1: Foundations, sets and logic}\n\\Topic[1a]{Sets, quantifiers, and functions}\n\\NamedDefinition{1}{Function}{For sets $A,B$, a function $f:A\\to B$ assigns each $a\\in A$ exactly one value $f(a)\\in B$. It is injective if $f(a)=f(a')\\Rightarrow a=a'$, surjective if $\\forall b\\in B\\,\\exists a\\in A:f(a)=b$, and bijective if both.}\n\\TaggedStatement{theorem}{Thm.}{2 (inverse criterion)}{A map $f:A\\to B$ is bijective iff there exists $g:B\\to A$ with $g\\circ f=\\operatorname{id}_A$ and $f\\circ g=\\operatorname{id}_B$. The two identities are both required unless injectivity or surjectivity is already known.}\n\\Proof{If $f$ is bijective, define $g(b)$ as the \\KeyTerm{unique preimage}. Conversely, $g\\circ f=\\operatorname{id}$ implies injectivity: $f(a)=f(a')\\Rightarrow a=g(f(a))=g(f(a'))=a'$. The other identity gives surjectivity since $b=f(g(b))$.}\n\\Assumption{Unless stated otherwise, families indexed by the empty set have union $\\varnothing$, intersection equal to the ambient universe, empty sum $0$, and empty product $1$.}\n\\textbf{De Morgan:}\\ $(\\bigcup_iA_i)^c=\\bigcap_iA_i^c$ and $(\\bigcap_iA_i)^c=\\bigcup_iA_i^c$.\nFor predicates $P,Q$, remember $P\\Rightarrow Q\\equiv\\neg P\\lor Q$ and its contrapositive $\\neg Q\\Rightarrow\\neg P$. Negating quantifiers swaps them: $\\neg(\\forall x\\,P(x))\\equiv\\exists x\\,\\neg P(x)$, while $\\neg(\\exists x\\,P(x))\\equiv\\forall x\\,\\neg P(x)$. A single counterexample refutes a universal claim; examples cannot prove it.\n\\Topic[1b]{Induction and extremal arguments}\n\\TaggedStatement{remark}{Principle}{3}{To prove $P(n)$ for all $n\\ge n_0$, prove $P(n_0)$ and $P(k)\\Rightarrow P(k+1)$ for arbitrary $k\\ge n_0$. Strong induction may assume $P(n_0),\\ldots,P(k)$; it is logically equivalent.}\n\\Example{1}{Show $1+3+\\cdots +(2n-1)=n^2$. The base case is $1=1^2$. If the claim holds at $n=k$, then adding $2k+1$ gives $k^2+2k+1=(k+1)^2$. State the arbitrary $k$ and close the quantified conclusion.}\n\\Caution{Do not assume the desired statement at $k+1$, and do not hide a stronger induction hypothesis. For recurrences, check every initial index needed by the step.}\nAn extremal proof selects a smallest or largest counterexample. Verify that the candidate set is nonempty and that the order is well founded. Minimal-counterexample template: assume failure; choose least $m$ failing; construct a smaller failing value or show all smaller values force $P(m)$, contradiction.\n\\Worked{W1 [FND-A]}{equivalence relations}{Let $x\\sim y$ iff $x-y\\in\\mathbb Z$ on $\\mathbb R$. Describe the quotient.}{The relation is reflexive, symmetric, and transitive; \\Result{$[x]=x+\\mathbb Z$}. Every class has exactly one representative in $[0,1)$, so the quotient is parametrized by that half-open interval.}\n\\Alternative{fractional part}{Map $[x]\\mapsto x-\\lfloor x\\rfloor$. Integer translation leaves fractional part unchanged. Two representatives in $[0,1)$ differing by an integer differ by $0$, proving uniqueness.}\n\\Topic[1c]{Relations, cardinality, and proof diagnostics}\nFor a relation $R\\subseteq A\\times A$, distinguish reflexive, symmetric, antisymmetric, and transitive. Symmetric plus antisymmetric does not mean ``neither direction'': if both $aRb$ and $bRa$ occur, antisymmetry forces $a=b$. A partial order is reflexive, antisymmetric, transitive; a total order additionally compares every pair. An equivalence relation is reflexive, symmetric, transitive and partitions $A$ into disjoint nonempty classes. Conversely a partition defines equivalence by membership in the same cell.\n\\TaggedStatement{theorem}{Theorem}{2A}{Cantor's diagonal argument shows there is no surjection $A\\to\\mathcal P(A)$. Hence $|A|<|\\mathcal P(A)|$ for every set $A$.}\n\\Proof{Given $f:A\\to\\mathcal P(A)$, set $D=\\{a\\in A:a\\notin f(a)\\}$. If $D=f(d)$, then \\Result{$d\\in D\\iff d\\notin D$}, contradiction.}\nCountability patterns: a subset of a countable set is countable; a finite product of countable sets is countable; a countable union of countable sets needs a selected enumeration. The rationals are countable by diagonal enumeration of integer pairs, while binary sequences are uncountable by changing the $n$th digit of the $n$th listed sequence.\n\\Caution{Diagonal arguments construct an object outside an alleged exhaustive list. Specify that the constructed object belongs to the target set and explain why it differs from every listed entry.}\n\\Example{1A}{To prove $\\sqrt2$ irrational, assume $\\sqrt2=p/q$ in lowest terms. Then $p^2=2q^2$, so $p$ is even; writing $p=2r$ yields $q^2=2r^2$, so $q$ is even, contradicting lowest terms. The lemma ``even square implies even integer'' follows by contraposition from odd squares being odd.}\n\\Topic[1d]{Divisibility and congruence methods}\nEuclidean division gives unique $q,r$ with $a=bq+r$ and $0\\le r<|b|$ for $b\\ne0$. Congruence respects addition and multiplication, so polynomial evaluation descends modulo $n$. Cancellation of $c$ in $ac\\equiv bc\\pmod n$ is valid when $\\gcd(c,n)=1$; otherwise divide the modulus by the appropriate gcd.\n\\TaggedStatement{theorem}{Theorem}{2B}{If $p$ is prime and $p\\mid ab$, then $p\\mid a$ or $p\\mid b$. Every integer $n>1$ factors uniquely into primes up to order.}\n\\Proof{If $p\\nmid a$, then \\Hypothesis{$\\gcd(p,a)=1$}, so Bezout gives $px+ay=1$. Multiply by $b$; both $pxb$ and $aby$ are divisible by $p$, hence so is $b$. Existence of factorization follows by strong induction; the lemma strips matching primes to prove uniqueness.}\n\\Identity{Chinese remainder}{\\mathbb Z/(mn)\\cong\\mathbb Z/m\\times\\mathbb Z/n\\quad\\text{when }\\gcd(m,n)=1}\nFor simultaneous congruences $x\\equiv a_i\\pmod{n_i}$ with pairwise coprime moduli, set $N=\\prod n_i$, $N_i=N/n_i$, and choose $u_iN_i\\equiv1\\pmod{n_i}$. Then $x\\equiv\\sum a_iu_iN_i\\pmod N$. Check each modulus rather than trusting arithmetic.\n\\Example{1B}{Solve $x\\equiv2\\pmod3$, $x\\equiv3\\pmod5$, $x\\equiv2\\pmod7$. Here $N=105$ and one construction is $x\\equiv2(70)+3(21)+2(15)=233\\equiv23\\pmod{105}$, using inverses absorbed into the displayed coefficients. Direct substitution verifies all three.}\n\\textbf{Structural proof patterns.}\nTo prove two finite sets have equal size, a bijection is stronger than separate counting because it explains the identity. Injection both ways proves equal cardinality for arbitrary sets by Cantor--Schroeder--Bernstein. For recursively defined objects, verify existence, uniqueness, and closure at every stage.\n\\Worked{W1C [FND-A]}{\\HighlightTag{exercise}{bijection}}{Show $\\sum_{k=0}^{n}\\binom nk=2^n$.}{Count subsets of $[n]$. Grouping by size gives the sum; \\Method{encoding membership} by an $n$-bit word gives $2^n$. The correspondence sends $S$ to $(\\mathbf1_{1\\in S},\\ldots,\\mathbf1_{n\\in S})$.}\n\\HighlightedStatement{lemma}{Lemma}{3A}{If a finite directed acyclic graph has at least one vertex, it has a source and a sink.}\n\\Proof{Starting at any vertex and repeatedly \\Method{following an incoming edge} cannot continue forever without repeating a vertex and creating a cycle, so it ends at a source. Reverse edges for a sink.}\n\\Example{1C}{The recurrence $a_0=2$, $a_{n+1}=a_n^2-2$ defines integers by induction. If one also claims $a_n\\ge2$, include it in the induction invariant: equality persists from $a_0=2$. A formula guessed from initial terms remains conjectural until substituted and initial values checked.}\n\\Topic[1e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T1 Q1}}{Overlapping intervals}{Count the union of integers from $1$ to $7$ and from $4$ to $9$.}{\\Method{Count the overlap once.} Both intervals contain $4,5,6,7$. The first has $7$ elements and the second has $6$. Their union therefore has $9$ elements. Its endpoints also give $9$ directly.}\n\\Worked{\\HighlightTag{exercise}{T1 Q2}}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+4$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+4=2(2r^2+2)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\Worked{\\HighlightTag{paper}{Final Q1.3}}{Congruence partition}{Partition the integers $1$ through $27$ by their remainders modulo $6$.}{\\Method{Use quotient and remainder.} Each run of $6$ consecutive integers supplies one element of each residue class. The complete runs give $4$ per class. The final $3$ integers give one more to residues $1$ through $3$; residue zero still has $4$.}\n\\Worked{\\HighlightTag{exercise}{T1 Q4}}{Overlapping intervals}{Count the union of integers from $1$ to $10$ and from $7$ to $15$.}{\\Method{Count the overlap once.} Both intervals contain $7,8,9,10$. The first has $10$ elements and the second has $9$. Their union therefore has $15$ elements. Its endpoints also give $15$ directly.}\n\\Worked{\\HighlightTag{test}{Test Q1.5}}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+10$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+10=2(2r^2+5)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\Worked{\\HighlightTag{example}{Eg. 1.6}}{Congruence partition}{Partition the integers $1$ through $28$ by their remainders modulo $9$.}{\\Method{Use quotient and remainder.} Each run of $9$ consecutive integers supplies one element of each residue class. The complete runs give $3$ per class. The final $1$ integers give one more to residues $1$ through $1$; residue zero still has $3$.}\n\\Worked{\\HighlightTag{exercise}{T1 Q7}}{Overlapping intervals}{Count the union of integers from $1$ to $13$ and from $10$ to $21$.}{\\Method{Count the overlap once.} Both intervals contain $10,11,12,13$. The first has $13$ elements and the second has $12$. Their union therefore has $21$ elements. Its endpoints also give $21$ directly.}\n\\Worked{R1.8}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+6$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+6=2(2r^2+3)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\Worked{\\HighlightTag{paper}{Final Q1.9}}{Congruence partition}{Partition the integers $1$ through $28$ by their remainders modulo $12$.}{\\Method{Use quotient and remainder.} Each run of $12$ consecutive integers supplies one element of each residue class. The complete runs give $2$ per class. The final $4$ integers give one more to residues $1$ through $4$; residue zero still has $2$.}\n\\Worked{\\HighlightTag{exercise}{T1 Q10}}{Overlapping intervals}{Count the union of integers from $1$ to $16$ and from $13$ to $27$.}{\\Method{Count the overlap once.} Both intervals contain $13,14,15,16$. The first has $16$ elements and the second has $15$. Their union therefore has $27$ elements. Its endpoints also give $27$ directly.}\n\\Topic[1f]{Method checks}\n\\Worked{\\HighlightTag{test}{Test Q1.11}}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+2$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+2=2(2r^2+1)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\Worked{\\HighlightTag{example}{Eg. 1.12}}{Congruence partition}{Partition the integers $1$ through $77$ by their remainders modulo $15$.}{\\Method{Use quotient and remainder.} Each run of $15$ consecutive integers supplies one element of each residue class. The complete runs give $5$ per class. The final $2$ integers give one more to residues $1$ through $2$; residue zero still has $5$.}\n\\Worked{\\HighlightTag{exercise}{T1 Q13}}{Overlapping intervals}{Count the union of integers from $1$ to $19$ and from $16$ to $33$.}{\\Method{Count the overlap once.} Both intervals contain $16,17,18,19$. The first has $19$ elements and the second has $18$. Their union therefore has $33$ elements. Its endpoints also give $33$ directly.}\n\\Worked{R1.14}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+8$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+8=2(2r^2+4)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\Worked{R1.15}{Congruence partition}{Partition the integers $1$ through $77$ by their remainders modulo $18$.}{\\Method{Use quotient and remainder.} Each run of $18$ consecutive integers supplies one element of each residue class. The complete runs give $4$ per class. The final $5$ integers give one more to residues $1$ through $5$; residue zero still has $4$.}\n\\Worked{R1.16}{Overlapping intervals}{Count the union of integers from $1$ to $22$ and from $19$ to $39$.}{\\Method{Count the overlap once.} Both intervals contain $19,20,21,22$. The first has $22$ elements and the second has $21$. Their union therefore has $39$ elements. Its endpoints also give $39$ directly.}\n\\Worked{R1.17}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+4$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+4=2(2r^2+2)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\Worked{R1.18}{Congruence partition}{Partition the integers $1$ through $66$ by their remainders modulo $21$.}{\\Method{Use quotient and remainder.} Each run of $21$ consecutive integers supplies one element of each residue class. The complete runs give $3$ per class. The final $3$ integers give one more to residues $1$ through $3$; residue zero still has $3$.}\n\\Worked{R1.19}{Overlapping intervals}{Count the union of integers from $1$ to $25$ and from $22$ to $45$.}{\\Method{Count the overlap once.} Both intervals contain $22,23,24,25$. The first has $25$ elements and the second has $24$. Their union therefore has $45$ elements. Its endpoints also give $45$ directly.}\n\\Worked{R1.20}{Contrapositive}{For integers $m$, prove from parity alone that $m^2+10$ odd forces $m$ odd.}{\\Method{Use the contrapositive.} If $m=2r$, then $m^2+10=2(2r^2+5)$ is even. Thus an odd value excludes every even input. No assumption about the sign of $m$ is needed.}\n\\HighlightTag{check}{Check.} Check the domain before claiming a mapping is injective. A single counterexample needs two distinct inputs from that same domain with an equal output.\n\\HighlightTag{check}{Final check.} Verify the ambient set. A complement depends on the chosen universe. State that universe before exchanging unions with intersections.\n\\SheetColumnBreak\n\\SectionGroup{methods}\n\\SourceBlock{ALG-B}{Chapter 2: Linear algebra}\n\\Topic[2a]{Subspaces and bases}\n\\NamedDefinition{4}{Subspace}{A subset $W\\subseteq V$ is a subspace when $0\\in W$ and $au+bv\\in W$ for all $u,v\\in W$ and scalars $a,b$. Equivalently, $W$ is nonempty and closed under arbitrary linear combinations of two elements.}\n\\TaggedStatement{theorem}{Thm.}{5 (basis extension)}{Every linearly independent list in a finite-dimensional vector space extends to a basis; every spanning list contains a basis. Consequently all bases have the same length, denoted $\\dim V$.}\n\\Proof{Add vectors from a fixed finite spanning list until the independent list spans. The \\Method{exchange lemma} bounds any independent list by the spanning-list length, so this terminates. Deleting redundant vectors from a spanning list gives a basis; exchange then shows all bases have equal length.}\n\\ContinueBlock{ALG-B linear algebra}\n\\Identity{ALG-B dimension formula}{\\dim(U+W)=\\dim U+\\dim W-\\dim(U\\cap W)}\n\\Proof{Choose a basis $c_1,\\ldots,c_r$ of $U\\cap W$, extend it by $u_1,\\ldots,u_p$ to $U$ and by $w_1,\\ldots,w_q$ to $W$. The \\Method{concatenated list} $c,u,w$ spans $U+W$. If a linear combination vanishes, move the $u$-part to the $W$ side; it lies in $U\\cap W$, and independence in each extended basis makes all coefficients zero. Count.}\n\\Topic[2b]{Matrices and changes of basis}\nFor ordered bases $\\mathcal B=(b_1,\\ldots,b_n)$ and $\\mathcal C=(c_1,\\ldots,c_m)$, the matrix $[T]_{\\mathcal C\\leftarrow\\mathcal B}$ has column $j$ equal to $[T(b_j)]_{\\mathcal C}$. Thus\n$[T(v)]_{\\mathcal C}=[T]_{\\mathcal C\\leftarrow\\mathcal B}[v]_{\\mathcal B}$. Composition gives $[S\\circ T]_{\\mathcal D\\leftarrow\\mathcal B}=[S]_{\\mathcal D\\leftarrow\\mathcal C}[T]_{\\mathcal C\\leftarrow\\mathcal B}$.\nIf $P=[\\operatorname{id}]_{\\mathcal B\\leftarrow\\mathcal C}$, then $[v]_{\\mathcal B}=P[v]_{\\mathcal C}$ and the same operator has matrices $A_{\\mathcal C}=P^{-1}A_{\\mathcal B}P$. Read arrows before multiplying.\n\\Worked{W2 [ALG-B]}{rank-nullity}{Let $T:\\mathbb R^4\\to\\mathbb R^3$ have matrix $A=\\begin{pmatrix}1&0&1&2\\\\0&1&1&1\\\\1&1&2&3\\end{pmatrix}$. Find bases of kernel and image.}{Row three is the sum of rows one and two, while the \\KeyTerm{first two rows are independent}, so rank $A=2$ and nullity $2$. Solving $x_1+x_3+2x_4=0$, $x_2+x_3+x_4=0$ gives\n$x=s(-1,-1,1,0)^T+t(-2,-1,0,1)^T$.\nThe first two columns are independent and pivot columns of the original matrix; they form an image basis.}\n\\Caution{Pivot columns must be taken from the original matrix. Row operations preserve row space and rank, but generally change column space.}\n\\Topic[2c]{Eigenvalues and diagonalization}\n\\TaggedStatement{theorem}{Theorem}{6}{For $A\\in M_n(F)$, the following are equivalent: $A$ is diagonalizable; $F^n$ has a basis of eigenvectors; the sum of eigenspace dimensions is $n$; the minimal polynomial splits into distinct linear factors.}\nAlgebraic multiplicity is the multiplicity of $\\lambda$ in $\\chi_A(t)$; geometric multiplicity is $\\dim\\operatorname{ker}(A-\\lambda I)$. Always $1\\le m_g(\\lambda)\\le m_a(\\lambda)$. Distinct eigenvalues yield independent eigenvectors. A triangular matrix exposes eigenvalues on its diagonal but is not automatically diagonalizable.\n\\Example{2}{$A=\\begin{pmatrix}2&1\\\\0&2\\end{pmatrix}$ has characteristic polynomial $(t-2)^2$ but eigenspace $\\operatorname{ker}(A-2I)=\\operatorname{span}(e_1)$, hence no eigenbasis. By contrast $2I$ has the same characteristic polynomial and a two-dimensional eigenspace.}\n\\Topic[2d]{Determinants, inner products, and normal forms}\nThe determinant is the unique alternating multilinear map of the columns with $\\det I=1$. Consequently $\\det(AB)=\\det A\\det B$, $A$ is invertible iff $\\det A\\ne0$, and a row replacement preserves determinant while a row swap negates it. Cofactor expansion is a theorem, not the definition required in every argument.\nUse the convention that a complex inner product is linear in its first argument.\n\\TaggedStatement{theorem}{Theorem}{6A}{For an inner-product space, $|\\langle u,v\\rangle|\\le\\|u\\|\\|v\\|$, with equality iff $u,v$ are linearly dependent. \\HighlightTag{corollary}{Corollary.} $\\|u+v\\|\\le\\|u\\|+\\|v\\|$.}\n\\Proof{For $v\\ne0$, \\Method{nonnegativity} of $\\|u-tv\\|^2$ at $t=\\langle u,v\\rangle/\\|v\\|^2$ gives $\\|u\\|^2-|\\langle u,v\\rangle|^2/\\|v\\|^2\\ge0$. Equality means the residual is zero.}\nGram--Schmidt replaces an independent list $v_1,\\ldots,v_k$ by $u_j=v_j-\\sum_{i<j}\\langle v_j,e_i\\rangle e_i$ and $e_j=u_j/\\|u_j\\|$. It preserves successive spans. QR factorization records the orthonormal columns as $Q$ and coefficients as upper-triangular $R$.\n\\Caution{Similarity $P^{-1}AP$ preserves eigenvalues; row reduction generally does not. Congruence $P^TAP$ belongs to quadratic forms and preserves inertia rather than the full spectrum.}\n\\HighlightTag{proposition}{Proposition.} The Gram matrix of an independent real list is positive definite. \\textbf{Least squares.}\nFor real inconsistent $Ax=b$, minimize $\\|Ax-b\\|^2$. The normal equations are $A^TAx=A^Tb$; over $\\mathbb C$, replace transposes by adjoints. The residual is orthogonal to $\\operatorname{col}A$. Independent columns give a unique minimizer. QR is usually preferable to forming $A^*A$.\n\\Worked{W2A [ALG-B]}{projection}{Project $b=(1,2,0)^T$ onto the line spanned by $u=(1,1,1)^T$.}{The coefficient is \\Result{$\\langle b,u\\rangle/\\langle u,u\\rangle=3/3=1$}, so the projection is $u$ and the residual $(0,1,-1)^T$ is orthogonal to $u$.}\n\\NamedDefinition{6B}{Definition}{A bilinear form $B$ has matrix $M$ in a basis when $B(x,y)=[x]^TM[y]$. Under basis change $[x]_{\\mathcal B}=P[x]_{\\mathcal C}$, the matrix changes by congruence $M_{\\mathcal C}=P^TM_{\\mathcal B}P$.}\nFor a real symmetric form, Sylvester's law says the counts of positive, negative, and zero squares in a diagonal form are basis-independent. Completing squares is often faster than eigenvalue calculation. Positive definiteness tests: all eigenvalues positive; $x^TAx>0$ for $x\\ne0$; or, for symmetric $A$, all leading principal minors positive.\n\\Caution{Normal equations characterize stationary points because the objective is convex. In a general nonlinear least-squares problem, a zero gradient may not be the global minimum.}\n\\textbf{Canonical form and multilinear algebra.}\nFor a linear operator, the minimal polynomial divides the characteristic polynomial and has the same distinct roots. Cayley--Hamilton gives $\\chi_A(A)=0$, allowing high powers to reduce modulo $\\chi_A$. If $m_A(t)=\\prod(t-\\lambda_i)$ has distinct roots, spectral projections can be written\n$P_i=\\prod_{j\\ne i}(A-\\lambda_jI)/(\\lambda_i-\\lambda_j)$ and $A=\\sum_i\\lambda_iP_i$.\nThey satisfy $P_iP_j=0$ for $i\\ne j$, $P_i^2=P_i$, and $\\sum P_i=I$.\n\\TaggedStatement{theorem}{Theorem}{6C}{Every matrix over an algebraically closed field is similar to a direct sum of Jordan blocks $J_r(\\lambda)$. The exponent of $(t-\\lambda)$ in the minimal polynomial is the largest $\\lambda$-block size.}\n\\Example{2C}{If $N^3=0$ but $N^2\\ne0$ on a four-dimensional space and $\\operatorname{rank}N=2$, nilpotent blocks must have total size $4$, largest size $3$, and number of blocks $4-\\operatorname{rank}N=2$. Thus the partition is $3+1$.}\nThe exterior product is alternating: $v\\wedge v=0$ and $v_{\\sigma(1)}\\wedge\\cdots\\wedge v_{\\sigma(k)}=\\operatorname{sgn}(\\sigma)v_1\\wedge\\cdots\\wedge v_k$. A linear map induces $\\bigwedge^kT$; on top degree it multiplies by $\\det T$. Hence determinant measures oriented volume and singularity.\n\\Caution{Jordan form is sensitive to small perturbations and basis choices. Use it for exact structure; use Schur or singular-value decompositions for stable numerical work.}\n\\Topic[2e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T2 Q1}}{Solve by elimination}{Solve $x+y=3$ and $x+4y=6$.}{\\Method{Subtract the first row.} The coefficient of $y$ becomes $3$ and the right side becomes $3$, giving \\Result{$y=1$}. Back substitution gives $x=2$. The coefficient determinant is $3$, so the system is consistent and has no other solution.}\n\\Worked{\\HighlightTag{exercise}{T2 Q2}}{Gram determinant}{For $u=(1,2)$ and $v=(0,5)$, compute the determinant of their Gram matrix.}{\\Method{Relate the Gram matrix to the column matrix.} With $A=(u\\ v)$ the Gram matrix is $A^TA$. Its determinant is $\\det(A)^2=25$. This also certifies that the two vectors are independent. \\HighlightTag{check}{The determinant} is the squared area, not the area.}\n\\Worked{\\HighlightTag{paper}{Final Q2.3}}{Orthogonal projection}{Project $(12,24)$ onto the line spanned by $(1,2)$.}{\\Method{Check membership first.} The vector equals \\Result{$12(1,2)$}, so it is fixed by the orthogonal projector. Equivalently the residual is zero and hence orthogonal to the line. For a general vector, use $(u\\cdot v)v/(v\\cdot v)$ with the nonzero spanning vector $v$.}\n\\Worked{\\HighlightTag{exercise}{T2 Q4}}{Solve by elimination}{Solve $x+y=9$ and $x+7y=33$.}{\\Method{Subtract the first row.} The coefficient of $y$ becomes $6$ and the right side becomes $24$, giving $y=4$. Back substitution gives $x=5$. The coefficient determinant is $6$, so the system is consistent and has no other solution.}\n\\Worked{\\HighlightTag{test}{Test Q2.5}}{Gram determinant}{For $u=(1,5)$ and $v=(0,8)$, compute the determinant of their Gram matrix.}{\\Method{Relate the Gram matrix to the column matrix.} With $A=(u\\ v)$ the Gram matrix is $A^TA$. Its determinant is $\\det(A)^2=64$. This also certifies that the two vectors are independent. \\HighlightTag{check}{The determinant} is the squared area, not the area.}\n\\Worked{\\HighlightTag{example}{Eg. 2.6}}{Orthogonal projection}{Project $(18,36)$ onto the line spanned by $(1,2)$.}{\\Method{Check membership first.} The vector equals $18(1,2)$, so it is fixed by the orthogonal projector. Equivalently the residual is zero and hence orthogonal to the line. For a general vector, use $(u\\cdot v)v/(v\\cdot v)$ with the nonzero spanning vector $v$.}\n\\Worked{\\HighlightTag{exercise}{T2 Q7}}{Solve by elimination}{Solve $x+y=6$ and $x+10y=24$.}{\\Method{Subtract the first row.} The coefficient of $y$ becomes $9$ and the right side becomes $18$, giving \\Result{$y=2$}. Back substitution gives $x=4$. The coefficient determinant is $9$, so the system is consistent and has no other solution.}\n\\Worked{R2.8}{Gram determinant}{For $u=(1,3)$ and $v=(0,11)$, compute the determinant of their Gram matrix.}{\\Method{Relate the Gram matrix to the column matrix.} With $A=(u\\ v)$ the Gram matrix is $A^TA$. Its determinant is $\\det(A)^2=121$. This also certifies that the two vectors are independent. The determinant is the squared area, not the area.}\n\\Topic[2f]{Method checks}\n\\Worked{\\HighlightTag{paper}{Final Q2.9}}{Orthogonal projection}{Project $(24,48)$ onto the line spanned by $(1,2)$.}{\\Method{Check membership first.} The vector equals $24(1,2)$, so it is fixed by the orthogonal projector. Equivalently the residual is zero and hence orthogonal to the line. For a general vector, use $(u\\cdot v)v/(v\\cdot v)$ with the nonzero spanning vector $v$.}\n\\Worked{\\HighlightTag{exercise}{T2 Q10}}{Solve by elimination}{Solve $x+y=8$ and $x+13y=68$.}{\\Method{Subtract the first row.} The coefficient of $y$ becomes $12$ and the right side becomes $60$, giving $y=5$. Back substitution gives $x=3$. The coefficient determinant is $12$, so the system is consistent and has no other solution.}\n\\Worked{\\HighlightTag{test}{Test Q2.11}}{Gram determinant}{For $u=(1,1)$ and $v=(0,14)$, compute the determinant of their Gram matrix.}{\\Method{Relate the Gram matrix to the column matrix.} With $A=(u\\ v)$ the Gram matrix is $A^TA$. Its determinant is $\\det(A)^2=196$. This also certifies that the two vectors are independent. The determinant is the squared area, not the area.}\n\\Worked{\\HighlightTag{example}{Eg. 2.12}}{Orthogonal projection}{Project $(30,60)$ onto the line spanned by $(1,2)$.}{\\Method{Check membership first.} The vector equals $30(1,2)$, so it is fixed by the orthogonal projector. Equivalently the residual is zero and hence orthogonal to the line. For a general vector, use $(u\\cdot v)v/(v\\cdot v)$ with the nonzero spanning vector $v$.}\n\\Worked{\\HighlightTag{exercise}{T2 Q13}}{Solve by elimination}{Solve $x+y=5$ and $x+16y=50$.}{\\Method{Subtract the first row.} The coefficient of $y$ becomes $15$ and the right side becomes $45$, giving $y=3$. Back substitution gives $x=2$. The coefficient determinant is $15$, so the system is consistent and has no other solution.}\n\\Worked{R2.14}{Gram determinant}{For $u=(1,4)$ and $v=(0,17)$, compute the determinant of their Gram matrix.}{\\Method{Relate the Gram matrix to the column matrix.} With $A=(u\\ v)$ the Gram matrix is $A^TA$. Its determinant is $\\det(A)^2=289$. This also certifies that the two vectors are independent. The determinant is the squared area, not the area.}\n\\Worked{R2.15}{Orthogonal projection}{Project $(36,72)$ onto the line spanned by $(1,2)$.}{\\Method{Check membership first.} The vector equals $36(1,2)$, so it is fixed by the orthogonal projector. Equivalently the residual is zero and hence orthogonal to the line. For a general vector, use $(u\\cdot v)v/(v\\cdot v)$ with the nonzero spanning vector $v$.}\n\\Worked{R2.16}{Solve by elimination}{Solve $x+y=6$ and $x+19y=24$.}{\\Method{Subtract the first row.} The coefficient of $y$ becomes $18$ and the right side becomes $18$, giving $y=1$. Back substitution gives $x=5$. The coefficient determinant is $18$, so the system is consistent and has no other solution.}\n\\Worked{R2.17}{Gram determinant}{For $u=(1,2)$ and $v=(0,20)$, compute the determinant of their Gram matrix.}{\\Method{Relate the Gram matrix to the column matrix.} With $A=(u\\ v)$ the Gram matrix is $A^TA$. Its determinant is $\\det(A)^2=400$. This also certifies that the two vectors are independent. The determinant is the squared area, not the area.}\n\\HighlightTag{check}{Check.} Read rank and nullity from the same matrix over the same field. Rounding row-reduction entries can disguise a genuine zero pivot, so keep exact fractions when the input is exact. Use the original rows when interpreting residuals.\n\\SheetColumnBreak\n\\SectionGroup{applications}\n\\SourceBlock{CAL-C}{Chapter 3: Differential and integral calculus}\n\\Topic[3a]{Differentiation and Taylor control}\n\\TaggedStatement{theorem}{Thm.}{7 (Taylor with remainder)}{If $f\\in C^{n+1}$ on an interval containing $a$ and $x$, then for some $\\xi$ between them,\n$f(x)=\\sum_{k=0}^{n}f^{(k)}(a)(x-a)^k/k!+R_n$, where $R_n=f^{(n+1)}(\\xi)(x-a)^{n+1}/(n+1)!$.\nHence a bound $|f^{(n+1)}|\\le M$ gives error at most $M|x-a|^{n+1}/(n+1)!$.}\n\\Example{3}{For $|x|\\le 1/2$, approximate $e^x$ by $1+x+x^2/2$. Since $e^\\xi\\le e^{1/2}$ on the interval, the absolute error is at most $e^{1/2}|x|^3/6$. The bound follows from the theorem; decimal agreement is not a proof.}\n\\Identity{Product and chain rules}{(fg)'=f'g+fg',\\qquad(f\\circ g)'=(f'\\circ g)g'}\n\\Identity{Inverse derivative}{(f^{-1})'(y)=1/f'(f^{-1}(y))\\quad(f'\\ne0)}\n\\Caution{The inverse rule is local and assumes an inverse branch. For $x^2$, specify $x>0$ or $x<0$. At a cusp or endpoint, one-sided behavior may replace differentiability.}\n\\Topic[3b]{Integration patterns}\n$\\int_a^b fg'\\,dx=[fg]_a^b-\\int_a^b f'g\\,dx$. Substitution gives $\\int_{g(a)}^{g(b)}h(u)\\,du=\\int_a^b h(g(x))g'(x)\\,dx$.\nFor improper integrals, introduce limits before applying algebra: $\\int_1^\\infty f=\\lim_{R\\to\\infty}\\int_1^R f$. Absolute convergence implies convergence; conditional convergence does not justify arbitrary rearrangement.\n\\ContinueBlock{CAL-C integration}\n\\Topic[3c]{Improper-integral tests}\n\\Worked{W3 [CAL-C]}{parameter integral}{Evaluate $I(a)=\\int_0^1\\frac{x^a-1}{\\log x}\\,dx$ for $a>-1$.}{\\Method{Differentiate under the integral sign} after domination on compact $a$-intervals: $I'(a)=\\int_0^1x^a\\,dx=1/(a+1)$. Since $I(0)=0$, integration gives $I(a)=\\log(a+1)$.}\n\\Alternative{Fubini}{Use $(x^a-1)/\\log x=\\int_0^a x^t\\,dt$ and interchange integrals; absolute integrability on a bounded $t$-interval supplies the justification.}\n\\Topic[3d]{Sequences and power series}\n\\TaggedStatement{theorem}{Theorem}{8}{A power series $\\sum_{n\\ge0}a_n(x-c)^n$ has a radius $R\\in[0,\\infty]$: it converges absolutely for $|x-c|<R$ and diverges for $|x-c|>R$. Endpoints require separate tests. Inside the interval it may be differentiated and integrated termwise without changing $R$.}\n$(1-x)^{-1}=\\sum_{n\\ge0}x^n$; $e^x=\\sum_{n\\ge0}x^n/n!$; $\\log(1+x)=\\sum_{n\\ge1}(-1)^{n+1}x^n/n$.\nvalid respectively for $|x|<1$, all $x$, and $-1<x\\le1$ with endpoint analysis. Ratio test: if $|a_{n+1}/a_n|\\to L$, then the scalar series converges absolutely for $L<1$ and diverges for $L>1$; $L=1$ says nothing.\n\\Example{4}{$\\sum n^{-1}$ diverges although terms tend to zero. The alternating harmonic series converges by the alternating-series test but not absolutely. Its truncation error after $N$ terms is at most $1/(N+1)$ and has the sign of the first omitted term.}\n\\textbf{ODEs and vector calculus.}\nA first-order linear equation $y'+p(x)y=q(x)$ has integrating factor $\\mu=e^{\\int p}$ and $(\\mu y)'=\\mu q$. A separable equation $y'=g(x)h(y)$ permits division by $h(y)$ only after recording equilibrium solutions where $h(y)=0$. For $y'=ay(1-y/K)$ with $0<y(0)<K$, separation gives $y(t)=K/(1+Ce^{-at})$.\n\\TaggedStatement{theorem}{Theorem}{8A}{If $F=(P,Q)$ is continuously differentiable on a simply connected planar domain and $P_y=Q_x$, then $F=\\nabla\\phi$ and line integrals depend only on endpoints.}\nTo find $\\phi$, integrate $P$ in $x$: $\\phi(x,y)=\\int P(x,y)\\,dx+C(y)$, then compare $\\phi_y$ with $Q$. On domains with holes, curl zero need not imply a global potential; $(-y/(x^2+y^2),x/(x^2+y^2))$ is the standard warning.\nFor $C^1$ fields on suitable piecewise-smooth oriented domains or surfaces,\n$\\oint_{\\partial D}P\\,dx+Q\\,dy=\\iint_D(Q_x-P_y)\\,dA$ and $\\iint_S(\\nabla\\times F)\\cdot n\\,dS=\\oint_{\\partial S}F\\cdot dr$.\nOrient boundary and normal consistently. The divergence theorem converts outward flux: $\\iint_{\\partial V}F\\cdot n\\,dS=\\iiint_V\\nabla\\cdot F\\,dV$.\n\\Worked{W3A [CAL-C]}{optimization}{Minimize $x^2+y^2$ subject to $xy=1$, $x,y>0$.}{\\Method{Lagrange equations} $(2x,2y)=\\lambda(y,x)$ imply $x=y$ after positivity; the constraint gives $x=y=1$, value $2$. Alternatively AM--GM gives $x^2+y^2\\ge2xy=2$ with equality at $x=y$. Check that the feasible set is noncompact but the inequality supplies a global bound and equality case.}\n\\textbf{Numerical approximation checks.}\nComposite trapezoidal and Simpson rules on $[a,b]$ with mesh $h$ have global errors $O(h^2)$ and $O(h^4)$ under their standard derivative bounds. Simpson uses an even number of subintervals. For $f\\in C^2$ near a simple root, Newton iteration is locally quadratic, but may diverge from a poor initial guess.\n\\Worked{W3C [CAL-C]}{Newton step}{Approximate $\\sqrt2$ from $x_0=3/2$.}{For $f(x)=x^2-2$, \\Result{$x_{n+1}=(x_n+2/x_n)/2$}. Thus $x_1=17/12$ and $x_2=577/408$; both exceed $\\sqrt2$, giving successive upper bounds.}\n\\Identity{Central difference}{f'(x)=\\frac{f(x+h)-f(x-h)}{2h}+O(h^2)\\quad(f'''\\text{ bounded near }x)}\nThe truncation estimate improves as $h\\downarrow0$, while floating-point cancellation worsens; numerical error balances both.\n\\Topic[3e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T3 Q1}}{Tangent line}{Find the tangent to $f(x)=x^2+1x$ at $x=2$.}{\\Method{Use the point and the slope.} Here $f(2)=6$ and $f'(2)=5$. The tangent is $y=6+5(x-2)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{\\HighlightTag{exercise}{T3 Q2}}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+2)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+2)\\,du=2+1/2$. \\HighlightTag{check}{The positive result} agrees with the sign of the original integrand.}\n\\Worked{\\HighlightTag{paper}{Final Q3.3}}{Stationary point}{Classify the critical point of $f(x)=x^2-8x+3$.}{\\Method{Complete the square.} The polynomial is $(x-4)^2+3-16$. Hence the stationary point $x=4$ is the unique global minimizer. Its minimum value is $-13$. The positive second derivative agrees with this classification.}\n\\Worked{\\HighlightTag{exercise}{T3 Q4}}{Tangent line}{Find the tangent to $f(x)=x^2+4x$ at $x=5$.}{\\Method{Use the point and the slope.} Here $f(5)=45$ and $f'(5)=14$. The tangent is $y=45+14(x-5)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{\\HighlightTag{test}{Test Q3.5}}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+5)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+5)\\,du=5+1/2$. \\HighlightTag{check}{The positive result} agrees with the sign of the original integrand.}\n\\Worked{\\HighlightTag{example}{Eg. 3.6}}{Stationary point}{Classify the critical point of $f(x)=x^2-6x+1$.}{\\Method{Complete the square.} The polynomial is $(x-3)^2+1-9$. Hence the stationary point $x=3$ is the unique global minimizer. Its minimum value is $-8$. The positive second derivative agrees with this classification.}\n\\Worked{\\HighlightTag{exercise}{T3 Q7}}{Tangent line}{Find the tangent to $f(x)=x^2+2x$ at $x=4$.}{\\Method{Use the point and the slope.} Here $f(4)=24$ and $f'(4)=10$. The tangent is $y=24+10(x-4)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{R3.8}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+3)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+3)\\,du=3+1/2$. The positive result agrees with the sign of the original integrand.}\n\\Worked{\\HighlightTag{paper}{Final Q3.9}}{Stationary point}{Classify the critical point of $f(x)=x^2-4x+4$.}{\\Method{Complete the square.} The polynomial is $(x-2)^2+4-4$. Hence the stationary point $x=2$ is the unique global minimizer. Its minimum value is $0$. The positive second derivative agrees with this classification.}\n\\Worked{\\HighlightTag{exercise}{T3 Q10}}{Tangent line}{Find the tangent to $f(x)=x^2+5x$ at $x=3$.}{\\Method{Use the point and the slope.} Here $f(3)=24$ and $f'(3)=11$. The tangent is $y=24+11(x-3)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{\\HighlightTag{test}{Test Q3.11}}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+1)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+1)\\,du=1+1/2$. The positive result agrees with the sign of the original integrand.}\n\\Worked{\\HighlightTag{example}{Eg. 3.12}}{Stationary point}{Classify the critical point of $f(x)=x^2-10x+2$.}{\\Method{Complete the square.} The polynomial is $(x-5)^2+2-25$. Hence the stationary point $x=5$ is the unique global minimizer. Its minimum value is $-23$. The positive second derivative agrees with this classification.}\n\\Topic[3f]{Method checks}\n\\Worked{\\HighlightTag{exercise}{T3 Q13}}{Tangent line}{Find the tangent to $f(x)=x^2+3x$ at $x=2$.}{\\Method{Use the point and the slope.} Here $f(2)=10$ and $f'(2)=7$. The tangent is $y=10+7(x-2)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{R3.14}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+4)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+4)\\,du=4+1/2$. The positive result agrees with the sign of the original integrand.}\n\\Worked{R3.15}{Stationary point}{Classify the critical point of $f(x)=x^2-8x+5$.}{\\Method{Complete the square.} The polynomial is $(x-4)^2+5-16$. Hence the stationary point $x=4$ is the unique global minimizer. Its minimum value is $-11$. The positive second derivative agrees with this classification.}\n\\Worked{R3.16}{Tangent line}{Find the tangent to $f(x)=x^2+1x$ at $x=5$.}{\\Method{Use the point and the slope.} Here $f(5)=30$ and $f'(5)=11$. The tangent is $y=30+11(x-5)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{R3.17}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+2)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+2)\\,du=2+1/2$. The positive result agrees with the sign of the original integrand.}\n\\Worked{R3.18}{Stationary point}{Classify the critical point of $f(x)=x^2-6x+3$.}{\\Method{Complete the square.} The polynomial is $(x-3)^2+3-9$. Hence the stationary point $x=3$ is the unique global minimizer. Its minimum value is $-6$. The positive second derivative agrees with this classification.}\n\\Worked{R3.19}{Tangent line}{Find the tangent to $f(x)=x^2+4x$ at $x=4$.}{\\Method{Use the point and the slope.} Here $f(4)=32$ and $f'(4)=12$. The tangent is $y=32+12(x-4)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{R3.20}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+5)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+5)\\,du=5+1/2$. The positive result agrees with the sign of the original integrand.}\n\\Worked{R3.21}{Stationary point}{Classify the critical point of $f(x)=x^2-4x+1$.}{\\Method{Complete the square.} The polynomial is $(x-2)^2+1-4$. Hence the stationary point $x=2$ is the unique global minimizer. Its minimum value is $-3$. The positive second derivative agrees with this classification.}\n\\Worked{R3.22}{Tangent line}{Find the tangent to $f(x)=x^2+2x$ at $x=3$.}{\\Method{Use the point and the slope.} Here $f(3)=15$ and $f'(3)=8$. The tangent is $y=15+8(x-3)$. Checking at the base point identifies the correct intercept without expanding the line.}\n\\Worked{R3.23}{Change of variable}{Evaluate $\\int_0^1 2x(x^2+3)\\,dx$.}{\\Method{Transform the limits with the variable.} Put $u=x^2$ and use $du=2x\\,dx$. The limits remain $0$ and $1$, so the integral becomes $\\int_0^1(u+3)\\,du=3+1/2$. The positive result agrees with the sign of the original integrand.}\n\\Worked{R3.24}{Stationary point}{Classify the critical point of $f(x)=x^2-10x+4$.}{\\Method{Complete the square.} The polynomial is $(x-5)^2+4-25$. Hence the stationary point $x=5$ is the unique global minimizer. Its minimum value is $-21$. The positive second derivative agrees with this classification.}\n\\HighlightTag{check}{Check.} Change both limits. Reverse orientation if decreasing.\nCheck the sign before evaluating the antiderivative.\n\\HighlightTag{check}{Final check.} Check the endpoint rules. Reversing limits reverses the sign of an integral.\n\\SheetColumnBreak\n\\SectionGroup{review}\n\\SourceBlock{ANA-D}{Chapter 4: Real analysis}\n\\Topic[4a]{Metric language and sequential tests}\n\\NamedDefinition{9}{Metric convergence}{In a metric space $(X,d)$, $x_n\\to x$ means $\\forall\\varepsilon>0\\,\\exists N\\,\\forall n\\ge N:d(x_n,x)<\\varepsilon$. A sequence is Cauchy when $\\forall\\varepsilon>0\\,\\exists N\\,\\forall m,n\\ge N:d(x_m,x_n)<\\varepsilon$. Completeness means every Cauchy sequence converges in $X$.}\n\\TaggedStatement{theorem}{Thm.}{10 (closed-set criterion)}{A subset $F$ of a metric space is closed iff every sequence $(x_n)\\subset F$ converging in $X$ has its limit in $F$.}\n\\Proof{If $F$ is closed and $x\\notin F$, the \\KeyTerm{open complement} contains a ball about $x$, eventually contradicting $x_n\\in F$. Conversely, if $F$ is not closed, choose $x\\in\\overline F\\setminus F$ and $x_n\\in F\\cap B(x,1/n)$; then $x_n\\to x\\notin F$.}\n\\TaggedStatement{theorem}{Theorem}{11}{In $\\mathbb R^n$, compactness, closed-and-bounded, and sequential compactness are equivalent. In a general metric space, closed-and-bounded need not imply compactness.}\n\\Example{5}{The set $\\{e_n:n\\ge1\\}\\subset\\ell^2$ is closed and bounded, but $\\|e_m-e_n\\|=\\sqrt2$ for $m\\ne n$, so no subsequence is Cauchy and hence none converges.}\n\\Topic[4b]{Continuity and uniform continuity}\n\\NamedDefinition{12}{Continuity}{$f:X\\to Y$ is continuous at $x$ if $\\forall\\varepsilon>0\\,\\exists\\delta>0:d_X(x,y)<\\delta\\Rightarrow d_Y(f(x),f(y))<\\varepsilon$. It is uniformly continuous if one $\\delta$ works simultaneously for all $x,y\\in X$.}\n\\TaggedStatement{theorem}{Thm.}{13 (Heine--Cantor)}{A continuous map from a compact metric space to a metric space is uniformly continuous.}\n\\Proof{If not, some $\\varepsilon_0>0$ admits pairs $x_n,y_n$ with $d(x_n,y_n)<1/n$ but $d(f(x_n),f(y_n))\\ge\\varepsilon_0$. Compactness gives $x_{n_k}\\to x$; then $y_{n_k}\\to x$. Continuity sends both image subsequences to $f(x)$, contradicting the \\Pitfall{fixed separation}.}\n\\Caution{For ordinary continuity $\\delta$ may depend on the base point; for uniform continuity it may not. The function $x^2$ is uniformly continuous on every bounded interval but not on all of $\\mathbb R$.}\n\\Worked{W4 [ANA-D]}{epsilon proof}{Prove $x^2$ is continuous at $a\\in\\mathbb R$.}{Given $\\varepsilon>0$, impose $|x-a|<1$, so $|x+a|\\le |x-a|+2|a|<1+2|a|$. Choose \\Result{$\\delta=\\min\\{1,\\varepsilon/(1+2|a|)\\}$}. Then $|x^2-a^2|=|x-a||x+a|<\\varepsilon$.}\n\\Topic[4c]{Contraction and interchange principles}\n\\TaggedStatement{theorem}{Theorem}{13A}{If $(X,d)$ is nonempty and complete and $T:X\\to X$ satisfies $d(Tx,Ty)\\le qd(x,y)$ for some $0\\le q<1$, then $T$ has a unique fixed point and every iteration $x_{n+1}=Tx_n$ converges to it.}\n\\Proof{The increments obey $d(x_{n+1},x_n)\\le q^nd(x_1,x_0)$, so the \\KeyTerm{geometric tail} makes $(x_n)$ Cauchy. Completeness gives $x_n\\to x^*$; Lipschitz continuity gives $Tx^*=x^*$. Two fixed points would satisfy $d(x^*,y^*)\\le qd(x^*,y^*)$, forcing equality.}\nFor integrable $f_n$ on a compact interval, uniform convergence permits $\\int f_n\\to\\int f$. Derivatives require more: if $f_n\\in C^1([a,b])$, $f_n(x_0)$ converges at one point, and $f_n'$ converges uniformly, then $f_n$ converges uniformly to differentiable $f$ with $f'=\\lim f_n'$.\n\\Example{5A}{On $[0,1]$, $f_n(x)=x^n$ converges pointwise to a discontinuous limit but $\\int_0^1x^n dx=1/(n+1)\\to0$. The integrals happen to converge; this does not upgrade pointwise convergence to uniform convergence. Indeed $\\sup_{x<1}x^n=1$.}\n\\Topic[4d]{Topology and measure essentials}\nOpen sets are closed under arbitrary unions and finite intersections. Closed sets reverse these operations. The closure $\\overline A$ is the smallest closed set containing $A$; the interior $A^\\circ$ is the largest open set contained in $A$; the boundary is $\\partial A=\\overline A\\setminus A^\\circ$. A point lies in $\\overline A$ iff every neighborhood meets $A$.\n\\ContinueBlock{ANA-D topology and measure}\n\\TaggedStatement{theorem}{Theorem}{13B}{A continuous image of a compact space is compact; a continuous real-valued function on a nonempty compact space attains its maximum and minimum.}\n\\Proof{Pull back an open cover of the image to an open cover of the domain, take a \\KeyTerm{finite subcover}, then push it forward. A compact subset of $\\mathbb R$ is closed and bounded, so its supremum and infimum belong to it.}\nMeasure rules: countable additivity for disjoint sets implies monotonicity, continuity from below $\\mu(\\bigcup A_n)=\\lim\\mu(A_n)$ for $A_n\\uparrow$, and continuity from above for $A_n\\downarrow$ when $\\mu(A_1)<\\infty$. Fatou gives $\\int\\liminf f_n\\le\\liminf\\int f_n$ for $f_n\\ge0$.\n\\Caution{Continuity from above needs a finite starting measure. Fubini without absolute integrability can change or destroy an iterated integral.}\n\\textbf{Connectedness and completeness consequences.}\nA space is connected iff it has no separation into two disjoint nonempty open sets. Continuous images of connected sets are connected; connected subsets of $\\mathbb R$ are intervals. Hence the intermediate value theorem is a topological statement: $f([a,b])$ is an interval containing the endpoint values.\n\\TaggedStatement{theorem}{Theorem}{13C}{In a complete metric space, a countable intersection of dense open sets is dense. Consequently a nonempty complete metric space cannot be a countable union of nowhere-dense closed sets.}\nNested compact sets in a metric space: if $K_1\\supseteq K_2\\supseteq\\cdots$ are nonempty compact sets, then $\\bigcap_nK_n\\ne\\varnothing$. If their diameters tend to zero in a complete metric space, the intersection contains exactly one point.\n\\Worked{W4C [ANA-D]}{fixed interval}{Suppose $f:[0,1]\\to[0,1]$ is continuous. Prove $f(c)=c$ for some $c$.}{Let $g(x)=f(x)-x$. Then $g(0)=f(0)\\ge0$ and $g(1)=f(1)-1\\le0$. If an endpoint value is zero, finish; otherwise the \\Method{intermediate value theorem} gives a zero between them.}\n\\Caution{Connected does not mean path-connected in arbitrary spaces. Compact does not mean sequentially compact without suitable countability or metric hypotheses.}\n\\textbf{Long worked problem with continuation.}\n\\Question{5}{ANA-D}{Let $(f_n)$ be continuous on $[0,1]$, suppose $f_n\\to f$ pointwise, and assume a common Lipschitz bound $|f_n(x)-f_n(y)|\\le L|x-y|$. Prove $f$ is continuous and determine whether convergence is uniform.}\n\\QuestionPart{a}{limit structure}{ANA-D}{Show that the pointwise limit retains the Lipschitz bound.}{For fixed $x,y$, \\Method{pass to the limit} in $|f_n(x)-f_n(y)|\\le L|x-y|$. Continuity of absolute value gives $|f(x)-f(y)|\\le L|x-y|$, so $f$ is Lipschitz and hence uniformly continuous.}\n\\QuestionPart{b}{finite-net argument}{ANA-D}{Prove uniform convergence using compactness and the common bound.}{Fix $\\varepsilon>0$. Choose a \\KeyTerm{finite $\\delta$-net} with $\\delta=\\varepsilon/(3L)$ when $L>0$. Pointwise convergence at the finitely many net points gives a single index after which every net-point error is below $\\varepsilon/3$. For arbitrary $x$, choose a nearby net point $x_j$ and split\n$|f_n(x)-f(x)|\\le |f_n(x)-f_n(x_j)|+|f_n(x_j)-f(x_j)|+|f(x_j)-f(x)|$.\nThe first and third terms are at most $L\\delta$, and the middle term is controlled by finiteness. The final selection of constants and the $L=0$ case continue on the next page.}\n\\Continuation{Q5(b) [ANA-D]}With $\\delta=\\varepsilon/(3L)$, each summand is at most $\\varepsilon/3$. Hence $\\lVert f_n-f\\rVert_\\infty<\\varepsilon$ for all sufficiently large $n$. If $L=0$, every $f_n$ and $f$ is constant, and convergence at one point is already uniform. Compactness is used precisely to make the net finite.\n\\Alternative{contradiction by subsequences}{If convergence were not uniform, choose $n_k\\uparrow\\infty$ and $x_k$ with $|f_{n_k}(x_k)-f(x_k)|\\ge\\varepsilon_0$. A convergent subsequence $x_{k_j}\\to x$ and the common Lipschitz bound reduce the error to the pointwise error at $x$, contradiction.}\n\\Caution{Pointwise convergence of continuous functions alone does not imply uniform convergence or continuity of the limit: $x^n\\to 0$ on $[0,1)$ and $x^n\\to1$ at $1$. The shared modulus of continuity is the decisive extra hypothesis.}\n\\Topic[4e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T4 Q1}}{Uniform bound}{Determine the uniform error of $f_n(x)=x/(4+n)$ from zero on $[0,2]$.}{\\Method{Maximize over the whole domain.} Since $x$ is nonnegative and the denominator is fixed, the supremum is $2/(4+n)$, attained at the right endpoint. It tends to zero. An explicit tolerance follows by taking $n>2/\\varepsilon$.}\n\\Worked{\\HighlightTag{exercise}{T4 Q2}}{Contraction iteration}{Find the fixed point of $T(x)=x/5+2$ on the real line.}{\\Method{Solve the fixed-point equation.} Rearranging gives $x^*=10/(4)$. The difference $T(x)-T(x^*)=(x-x^*)/5$ shrinks geometrically. Starting at any real $x_0$ the error after $j$ steps is $|x_0-x^*|/5^j$.}\n\\Worked{\\HighlightTag{paper}{Final Q4.3}}{Pointwise versus uniform}{On $[0,1]$ consider $g_n(x)=x^{n+3}$. Decide whether the pointwise limit is uniform.}{\\Method{Use continuity of the approximants.} The limit is zero for each $x<1$ and is one at $x=1$. It is discontinuous at the right endpoint, so the convergence is not uniform. Equivalently the supremum of the error on $[0,1)$ is one for every $n$.}\n\\Worked{\\HighlightTag{exercise}{T4 Q4}}{Uniform bound}{Determine the uniform error of $f_n(x)=x/(7+n)$ from zero on $[0,5]$.}{\\Method{Maximize over the whole domain.} Since $x$ is nonnegative and the denominator is fixed, the supremum is $5/(7+n)$, attained at the right endpoint. It tends to zero. An explicit tolerance follows by taking $n>5/\\varepsilon$.}\n\\Worked{\\HighlightTag{test}{Test Q4.5}}{Contraction iteration}{Find the fixed point of $T(x)=x/8+5$ on the real line.}{\\Method{Solve the fixed-point equation.} Rearranging gives $x^*=40/(7)$. The difference $T(x)-T(x^*)=(x-x^*)/8$ shrinks geometrically. Starting at any real $x_0$ the error after $j$ steps is $|x_0-x^*|/8^j$.}\n\\Worked{\\HighlightTag{example}{Eg. 4.6}}{Pointwise versus uniform}{On $[0,1]$ consider $g_n(x)=x^{n+1}$. Decide whether the pointwise limit is uniform.}{\\Method{Use continuity of the approximants.} The limit is zero for each $x<1$ and is one at $x=1$. It is discontinuous at the right endpoint, so the convergence is not uniform. Equivalently the supremum of the error on $[0,1)$ is one for every $n$.}\n\\Worked{\\HighlightTag{exercise}{T4 Q7}}{Uniform bound}{Determine the uniform error of $f_n(x)=x/(10+n)$ from zero on $[0,4]$.}{\\Method{Maximize over the whole domain.} Since $x$ is nonnegative and the denominator is fixed, the supremum is $4/(10+n)$, attained at the right endpoint. It tends to zero. An explicit tolerance follows by taking $n>4/\\varepsilon$.}\n\\Topic[4f]{Method checks}\n\\Worked{R4.8}{Contraction iteration}{Find the fixed point of $T(x)=x/11+3$ on the real line.}{\\Method{Solve the fixed-point equation.} Rearranging gives $x^*=33/(10)$. The difference $T(x)-T(x^*)=(x-x^*)/11$ shrinks geometrically. Starting at any real $x_0$ the error after $j$ steps is $|x_0-x^*|/11^j$.}\n\\Worked{\\HighlightTag{paper}{Final Q4.9}}{Pointwise versus uniform}{On $[0,1]$ consider $g_n(x)=x^{n+4}$. Decide whether the pointwise limit is uniform.}{\\Method{Use continuity of the approximants.} The limit is zero for each $x<1$ and is one at $x=1$. It is discontinuous at the right endpoint, so the convergence is not uniform. Equivalently the supremum of the error on $[0,1)$ is one for every $n$.}\n\\Worked{\\HighlightTag{exercise}{T4 Q10}}{Uniform bound}{Determine the uniform error of $f_n(x)=x/(13+n)$ from zero on $[0,3]$.}{\\Method{Maximize over the whole domain.} Since $x$ is nonnegative and the denominator is fixed, the supremum is $3/(13+n)$, attained at the right endpoint. It tends to zero. An explicit tolerance follows by taking $n>3/\\varepsilon$.}\n\\Worked{\\HighlightTag{test}{Test Q4.11}}{Contraction iteration}{Find the fixed point of $T(x)=x/14+1$ on the real line.}{\\Method{Solve the fixed-point equation.} Rearranging gives \\Result{$x^*=14/(13)$}. The difference $T(x)-T(x^*)=(x-x^*)/14$ shrinks geometrically. Starting at any real $x_0$ the error after $j$ steps is $|x_0-x^*|/14^j$.}\n\\Worked{\\HighlightTag{example}{Eg. 4.12}}{Pointwise versus uniform}{On $[0,1]$ consider $g_n(x)=x^{n+2}$. Decide whether the pointwise limit is uniform.}{\\Method{Use continuity of the approximants.} The limit is zero for each $x<1$ and is one at $x=1$. It is discontinuous at the right endpoint, so the convergence is not uniform. Equivalently the supremum of the error on $[0,1)$ is one for every $n$.}\n\\Worked{\\HighlightTag{exercise}{T4 Q13}}{Uniform bound}{Determine the uniform error of $f_n(x)=x/(16+n)$ from zero on $[0,2]$.}{\\Method{Maximize over the whole domain.} Since $x$ is nonnegative and the denominator is fixed, the supremum is $2/(16+n)$, attained at the right endpoint. It tends to zero. An explicit tolerance follows by taking $n>2/\\varepsilon$.}\n\\Worked{R4.14}{Contraction iteration}{Find the fixed point of $T(x)=x/17+4$ on the real line.}{\\Method{Solve the fixed-point equation.} Rearranging gives $x^*=68/(16)$. The difference $T(x)-T(x^*)=(x-x^*)/17$ shrinks geometrically. Starting at any real $x_0$ the error after $j$ steps is $|x_0-x^*|/17^j$.}\n\\Worked{R4.15}{Pointwise versus uniform}{On $[0,1]$ consider $g_n(x)=x^{n+5}$. Decide whether the pointwise limit is uniform.}{\\Method{Use continuity of the approximants.} The limit is zero for each $x<1$ and is one at $x=1$. It is discontinuous at the right endpoint, so the convergence is not uniform. Equivalently the supremum of the error on $[0,1)$ is one for every $n$.}\n\\HighlightTag{check}{Final check.} Check the quantifiers. Uniform convergence requires one index for the entire domain. Pointwise convergence allows the required index to depend on the evaluation point. A limit established along a single sequence cannot prove a full limit.\n\\SheetPageBreak\n\\SectionGroup{foundations}\n\\SourceBlock{PRB-E}{Chapter 5: Probability}\n\\Topic[5a]{Events and conditioning}\n\\NamedDefinition{14}{Probability space}{A probability space is $(\\Omega,\\mathcal F,\\mathbb P)$, where $\\mathcal F$ is a sigma-algebra on $\\Omega$, $\\mathbb P:\\mathcal F\\to[0,1]$ is countably additive, and $\\mathbb P(\\Omega)=1$. For $\\mathbb P(B)>0$, $\\mathbb P(A\\mid B)=\\mathbb P(A\\cap B)/\\mathbb P(B)$.}\n\\Identity{Total probability}{\\mathbb P(A)=\\sum_i\\mathbb P(A\\mid B_i)\\mathbb P(B_i)}\n\\Identity{Bayes}{\\mathbb P(B_j\\mid A)=\\frac{\\mathbb P(A\\mid B_j)\\mathbb P(B_j)}{\\sum_i\\mathbb P(A\\mid B_i)\\mathbb P(B_i)}}\nThe partition $(B_i)$ must be disjoint, exhaustive, and have positive probabilities when conditional terms are used; Bayes also requires $\\mathbb P(A)>0$. Pairwise independence concerns pairs; mutual independence requires the product rule for every finite subfamily.\n\\Worked{W5 [PRB-E]}{Bayesian update}{A device comes from lines 1 and 2 with probabilities $.6,.4$; defect rates are $.02,.05$. Given a defect, find the probability it came from line 2.}{The \\KeyTerm{defect probability} is $.6(.02)+.4(.05)=.032$. Thus $\\mathbb P(L_2\\mid D)=.4(.05)/.032=5/8$.}\n\\Topic[5b]{Random variables and expectation}\n\\HighlightTag{lemma}{Lemma.} Tonelli gives these tail formulas for nonnegative $X$:\n$\\mathbb E X=\\int_0^\\infty\\mathbb P(X>t)\\,dt$. For integer-valued $X$, use $\\mathbb E X=\\sum_{k\\ge1}\\mathbb P(X\\ge k)$.\nFor finite sums, linearity $\\mathbb E(\\sum a_iX_i)=\\sum a_i\\mathbb EX_i$ needs integrability, not independence. With finite second moments, variance obeys $\\operatorname{Var}(X)=\\mathbb E(X^2)-(\\mathbb EX)^2$ and\n$\\operatorname{Var}(\\sum_iX_i)=\\sum_i\\operatorname{Var}(X_i)+2\\sum_{i<j}\\operatorname{Cov}(X_i,X_j)$.\n\\Example{6}{For indicators $I_i=\\mathbf1_{A_i}$, $\\mathbb E\\sum I_i=\\sum\\mathbb P(A_i)$. Counting fixed points of a uniformly random permutation gives expectation $n(1/n)=1$, despite dependence among the indicators.}\n\\Topic[5c]{Combinatorial probability and stopping}\nFor equally likely finite outcomes, $\\mathbb P(A)=|A|/|\\Omega|$ only after specifying the equiprobable sample space. Sampling $r$ objects without replacement from $N$ with $K$ marked objects gives\n$\\mathbb P(X=j)=\\binom Kj\\binom{N-K}{r-j}/\\binom Nr$;\nthe feasible range is $\\max(0,r-N+K)\\le j\\le\\min(r,K)$. With replacement, marked draws are binomial instead.\n\\TaggedStatement{method}{Method}{14A}{For a Markov model, condition on the first transition using a state that retains the restart property. Pair the resulting recurrence with boundary data and prove uniqueness, or identify the minimal nonnegative solution.}\n\\Example{6A}{A simple symmetric random walk on $\\{0,1,\\ldots,N\\}$ stops at $0$ or $N$. If $h_i$ is the chance of reaching $N$ first from $i$, then $h_i=(h_{i-1}+h_{i+1})/2$, $h_0=0$, $h_N=1$. Second differences vanish, so $h_i=i/N$. For a biased walk, solve $h_i=ph_{i+1}+(1-p)h_{i-1}$.}\n\\Caution{A recurrence solution needs boundary data and uniqueness. Optional stopping requires hypotheses: bounded $T$ suffices; another standard regime is $\\mathbb E T<\\infty$ with a deterministic bound on martingale increments. Uniform integrability of the stopped family is another route.}\n\\Topic[5d]{Markov chains and Poisson processes}\nA transition matrix $P$ has nonnegative rows summing to one; $(P^n)_{ij}=\\mathbb P(X_n=j\\mid X_0=i)$. A distribution is stationary when $\\pi P=\\pi$. Detailed balance $\\pi_iP_{ij}=\\pi_jP_{ji}$ implies stationarity by summing over $i$, but stationarity need not imply reversibility.\n\\Worked{W5A [PRB-E]}{stationary law}{For $P=\\begin{pmatrix}.8&.2\\\\.3&.7\\end{pmatrix}$, find $\\pi$.}{Solve $\\pi_1=.8\\pi_1+.3\\pi_2$ with $\\pi_1+\\pi_2=1$. Thus $.2\\pi_1=.3\\pi_2$, so \\Result{$\\pi=(.6,.4)$}.}\nFirst-step analysis for a hitting probability $h_i$ gives $h_i=\\sum_jP_{ij}h_j$ away from target boundaries. Expected hitting times satisfy $m_i=1+\\sum_jP_{ij}m_j$. Infinite-state chains require care: a formal solution may not be the desired minimal nonnegative one.\nFor a rate-$\\lambda$ Poisson process, $N(t)\\sim\\operatorname{Poisson}(\\lambda t)$, increments on disjoint intervals are independent, and waiting times are iid exponential$(\\lambda)$. Conditional on $N(t)=n$, the unordered event times behave as iid uniform points on $[0,t]$; ordered times are their order statistics.\n\\Example{6B}{Superposing independent Poisson processes of rates $\\lambda_1,\\lambda_2$ gives rate $\\lambda_1+\\lambda_2$. Given an arrival, its source label is 1 with probability $\\lambda_1/(\\lambda_1+\\lambda_2)$, independently across arrivals.}\n\\textbf{Entropy and information inequalities.}\nFor finite-alphabet variables, $H(X)=-\\sum_xp(x)\\log p(x)$ with $0\\log0=0$. Conditional entropy averages $H(X\\mid Y=y)$; mutual information\n$I(X;Y)=\\sum_{x,y}p(x,y)\\log[p(x,y)/(p(x)p(y))]=H(X)-H(X\\mid Y)\\ge0$.\nIt vanishes exactly when $X,Y$ are independent. Chain rule: $H(X,Y)=H(X)+H(Y\\mid X)$. Conditioning cannot increase entropy on average.\n\\TaggedStatement{theorem}{Theorem}{14C}{Gibbs' inequality: $D(p\\|q)=\\sum_{p(x)>0}p(x)\\log[p(x)/q(x)]\\ge0$, with $D=\\infty$ if some $q(x)=0<p(x)$, and equality iff $p=q$.}\n\\Proof{Otherwise use \\Method{$\\log u\\le u-1$} with $u=q(x)/p(x)$ over $p(x)>0$: $-D(p\\|q)\\le\\sum_{p>0}q(x)-1\\le0$.}\n\\Example{6C}{A fair bit has entropy $\\log2$. If it passes through a binary symmetric channel flipping with probability $\\varepsilon$, then $H(Y)=\\log2$ and $H(Y\\mid X)=h(\\varepsilon)$, so $I(X;Y)=\\log2-h(\\varepsilon)$. Information falls to zero at $\\varepsilon=1/2$.}\n\\Caution{Differential entropy may be negative and changes under coordinate scaling. Mutual information and relative entropy retain invariant operational meaning under bijective reparametrization.}\n\\SourceBlock{PRB-E2}{Chapter 5 continued: distributions and inequalities}\n\\textbf{Transforms and named laws.}\nParameters: binomial $n\\in\\mathbb N_0$, Bernoulli/binomial $p\\in[0,1]$, geometric $p\\in(0,1]$, Poisson/exponential $\\lambda>0$, and nondegenerate normal $\\sigma^2>0$.\nThe moment generating function $M_X(t)=\\mathbb E(e^{tX})$, when finite on a neighborhood of $0$, determines the law and satisfies $M_X^{(k)}(0)=\\mathbb E(X^k)$. Independence gives $M_{X+Y}=M_XM_Y$. Probability generating functions $G_X(s)=\\mathbb E(s^X)$ are often safer for nonnegative integer-valued variables.\n\\TaggedStatement{theorem}{Theorem}{15}{Markov: for $X\\ge0$ and $a>0$, $\\mathbb P(X\\ge a)\\le\\mathbb EX/a$. Chebyshev: if $\\operatorname{Var}(X)<\\infty$, then $\\mathbb P(|X-\\mathbb EX|\\ge a)\\le\\operatorname{Var}(X)/a^2$.}\n\\Proof{Since $X\\ge a\\mathbf1_{\\{X\\ge a\\}}$, \\Method{take expectations} for Markov. Apply Markov to $(X-\\mathbb EX)^2$ for Chebyshev.}\n\\Question{6}{PRB-E2}{Let $X_1,\\ldots,X_n$ be independent with mean $\\mu$ and variance $\\sigma^2<\\infty$. For $\\varepsilon>0$, bound $\\mathbb P(|\\bar X_n-\\mu|\\ge\\varepsilon)$ and identify the limiting conclusion.}\n\\QuestionPart{a}{variance scaling}{PRB-E2}{Compute the variance of the sample mean.}{\\Method{Independence kills covariance terms}, so $\\operatorname{Var}(\\bar X_n)=n^{-2}\\sum_i\\sigma^2=\\sigma^2/n$.}\n\\QuestionPart{b}{weak law}{PRB-E2}{Give a bound and limit.}{\\Method{Chebyshev} yields $\\mathbb P(|\\bar X_n-\\mu|\\ge\\varepsilon)\\le\\sigma^2/(n\\varepsilon^2)\\to0$. Thus $\\bar X_n\\to\\mu$ in probability. This proof does not assert almost-sure convergence or a central-limit approximation.}\n\\Alternative{bounded observations}{If independent $X_i\\in[a,b]$ with $a<b$, Hoeffding gives $2\\exp[-2n\\varepsilon^2/(b-a)^2]$. If $a=b$, the variables are deterministic.}\n\\Topic[5e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T5 Q1}}{Sampling without replacement}{Draw two objects from $4$ containing $1$ marked objects. Find the probability of exactly one marked draw.}{\\Method{Count unordered pairs.} There are $3$ mixed pairs and $\\binom{4}{2}=6$ total pairs, giving \\Result{$3/6$}. Sampling sequentially gives the same value after adding marked-first and marked-second patterns.}\n\\Worked{\\HighlightTag{exercise}{T5 Q2}}{Independent repeats}{Each of $3$ attempts succeeds independently with probability $1/5$. Find the probability of at least one success.}{\\Method{Use the complement.} All attempts fail with probability $(1-1/5)^{3}$, so the wanted probability is $1-(1-1/5)^{3}$. \\HighlightTag{check}{Independence justifies} multiplication on the complement. Adding single-attempt probabilities would count overlaps.}\n\\Worked{\\HighlightTag{paper}{Final Q5.3}}{Expected count}{In $6$ independent trials, an event occurs with probability $1/4$ per trial. Find the expectation.}{\\Method{Write indicators.} The count is $X=\\sum_{i=1}^{6}I_i$. By linearity $E[X]=6/4$. For the expectation alone the indicators need only the stated marginal probabilities. Independence gives \\Result{$\\operatorname{Var}(X)=6(1/4)(1-1/4)$}.}\n\\Worked{\\HighlightTag{exercise}{T5 Q4}}{Sampling without replacement}{Draw two objects from $7$ containing $4$ marked objects. Find the probability of exactly one marked draw.}{\\Method{Count unordered pairs.} There are $12$ mixed pairs and $\\binom{7}{2}=21$ total pairs, giving $12/21$. Sampling sequentially gives the same value after adding marked-first and marked-second patterns.}\n\\Worked{\\HighlightTag{test}{Test Q5.5}}{Independent repeats}{Each of $2$ attempts succeeds independently with probability $1/8$. Find the probability of at least one success.}{\\Method{Use the complement.} All attempts fail with probability $(1-1/8)^{2}$, so the wanted probability is $1-(1-1/8)^{2}$. \\HighlightTag{check}{Independence justifies} multiplication on the complement. Adding single-attempt probabilities would count overlaps.}\n\\Worked{\\HighlightTag{example}{Eg. 5.6}}{Expected count}{In $9$ independent trials, an event occurs with probability $1/3$ per trial. Find the expectation.}{\\Method{Write indicators.} The count is $X=\\sum_{i=1}^{9}I_i$. By linearity $E[X]=9/3$. For the expectation alone the indicators need only the stated marginal probabilities. Independence gives $\\operatorname{Var}(X)=9(1/3)(1-1/3)$.}\n\\Worked{\\HighlightTag{exercise}{T5 Q7}}{Sampling without replacement}{Draw two objects from $10$ containing $2$ marked objects. Find the probability of exactly one marked draw.}{\\Method{Count unordered pairs.} There are $16$ mixed pairs and $\\binom{10}{2}=45$ total pairs, giving \\Result{$16/45$}. Sampling sequentially gives the same value after adding marked-first and marked-second patterns.}\n\\Topic[5f]{Method checks}\n\\Worked{R5.8}{Independent repeats}{Each of $5$ attempts succeeds independently with probability $1/11$. Find the probability of at least one success.}{\\Method{Use the complement.} All attempts fail with probability $(1-1/11)^{5}$, so the wanted probability is $1-(1-1/11)^{5}$. Independence justifies multiplication on the complement. Adding single-attempt probabilities would count overlaps.}\n\\Worked{\\HighlightTag{paper}{Final Q5.9}}{Expected count}{In $12$ independent trials, an event occurs with probability $1/2$ per trial. Find the expectation.}{\\Method{Write indicators.} The count is $X=\\sum_{i=1}^{12}I_i$. By linearity $E[X]=12/2$. For the expectation alone the indicators need only the stated marginal probabilities. Independence gives $\\operatorname{Var}(X)=12(1/2)(1-1/2)$.}\n\\Worked{\\HighlightTag{exercise}{T5 Q10}}{Sampling without replacement}{Draw two objects from $13$ containing $5$ marked objects. Find the probability of exactly one marked draw.}{\\Method{Count unordered pairs.} There are $40$ mixed pairs and $\\binom{13}{2}=78$ total pairs, giving $40/78$. Sampling sequentially gives the same value after adding marked-first and marked-second patterns.}\n\\Worked{\\HighlightTag{test}{Test Q5.11}}{Independent repeats}{Each of $4$ attempts succeeds independently with probability $1/14$. Find the probability of at least one success.}{\\Method{Use the complement.} All attempts fail with probability $(1-1/14)^{4}$, so the wanted probability is $1-(1-1/14)^{4}$. Independence justifies multiplication on the complement. Adding single-attempt probabilities would count overlaps.}\n\\Worked{\\HighlightTag{example}{Eg. 5.12}}{Expected count}{In $15$ independent trials, an event occurs with probability $1/5$ per trial. Find the expectation.}{\\Method{Write indicators.} The count is $X=\\sum_{i=1}^{15}I_i$. By linearity $E[X]=15/5$. For the expectation alone the indicators need only the stated marginal probabilities. Independence gives $\\operatorname{Var}(X)=15(1/5)(1-1/5)$.}\n\\Worked{\\HighlightTag{exercise}{T5 Q13}}{Sampling without replacement}{Draw two objects from $16$ containing $3$ marked objects. Find the probability of exactly one marked draw.}{\\Method{Count unordered pairs.} There are $39$ mixed pairs and $\\binom{16}{2}=120$ total pairs, giving $39/120$. Sampling sequentially gives the same value after adding marked-first and marked-second patterns.}\n\\Worked{R5.14}{Independent repeats}{Each of $3$ attempts succeeds independently with probability $1/17$. Find the probability of at least one success.}{\\Method{Use the complement.} All attempts fail with probability $(1-1/17)^{3}$, so the wanted probability is $1-(1-1/17)^{3}$. Independence justifies multiplication on the complement. Adding single-attempt probabilities would count overlaps.}\n\\HighlightTag{check}{Check support.} Confirm the endpoints before summing a mass function or integrating a density; both carry the same total mass constraint.\n\\HighlightTag{check}{Final check.} Check that each event is measurable. A conditional probability is defined only on a conditioning event of positive probability. Record the support before integrating a density or summing a mass function. When two cases overlap, subtract the interaction once.\n\\SheetColumnBreak\n\\SectionGroup{methods}\n\\SourceBlock{STAT-F}{Chapter 6: Statistical inference}\n\\Topic[6a]{Conditional expectation}\n\\HighlightTag{paper}{PRB-E2}\n\\NamedDefinition{16}{Conditional expectation}{For $X\\in L^1$ and sub-sigma-algebra $\\mathcal G\\subseteq\\mathcal F$, $\\mathbb E[X\\mid\\mathcal G]$ is a $\\mathcal G$-measurable integrable $Y$ satisfying $\\int_GY\\,d\\mathbb P=\\int_GX\\,d\\mathbb P$ for every $G\\in\\mathcal G$. It is unique a.s.}\nKey rules: $\\mathbb E(\\mathbb E[X\\mid\\mathcal G])=\\mathbb EX$; if $Z$ is bounded and $\\mathcal G$-measurable, $\\mathbb E[ZX\\mid\\mathcal G]=Z\\mathbb E[X\\mid\\mathcal G]$; and for $\\mathcal H\\subseteq\\mathcal G$, $\\mathbb E(\\mathbb E[X\\mid\\mathcal G]\\mid\\mathcal H)=\\mathbb E[X\\mid\\mathcal H]$.\n\\Example{7}{If $X,Y$ are jointly normal, then $\\mathbb E[X\\mid Y]=\\mathbb EX+\\operatorname{Cov}(X,Y)\\operatorname{Var}(Y)^{-1}(Y-\\mathbb EY)$ when $\\operatorname{Var}(Y)>0$. The linear formula relies on joint normality; zero covariance alone does not usually imply independence.}\n\\Topic[6b]{Reading dependency diagrams}\n\\Caution{A diagram records a proposed factorization only after the graph semantics are declared. Arrows do not by themselves prove causality.}\n\\Topic[6c]{Estimation and likelihood}\nFor independent observations with densities or masses $f_{\\theta,i}$, likelihood is $L(\\theta;x)=\\prod_i f_{\\theta,i}(x_i)$; iid data use one $f_\\theta$. With dependence use the joint density. View $L$ as a function of $\\theta$, inspect boundaries, and compare candidates. An MLE need not be unbiased.\n\\Worked{W6A [PRB-E2]}{likelihood}{For $n\\ge1$ iid exponential observations with rate $\\lambda>0$ and $\\sum x_i>0$, find the MLE.}{$\\ell(\\lambda)=n\\log\\lambda-\\lambda\\sum x_i$. The \\KeyTerm{score} gives $\\widehat\\lambda=1/\\bar x$ and $\\ell''<0$. If all observations are zero, no finite rate maximizes the likelihood.}\nIf $T$ has mean $\\theta$ and variance $v$, the sample average of independent copies is unbiased with variance $v/n$. Mean-squared error decomposes as $\\operatorname{MSE}(\\widehat\\theta)=\\operatorname{Var}(\\widehat\\theta)+\\operatorname{Bias}(\\widehat\\theta)^2$.\n\\NamedDefinition{16A}{Definition}{A $(1-\\alpha)$ confidence procedure is a random set $C(X)$ with $\\mathbb P_\\theta(\\theta\\in C(X))\\ge1-\\alpha$ for every allowed $\\theta$. The parameter is fixed; the interval is random before data are observed.}\n\\Topic[6d]{Testing and asymptotic pivots}\nA test specifies a null hypothesis, alternative, statistic, and rejection region. Type I error is rejection under the null; its supremum is the size. Type II error is nonrejection under an alternative; power is one minus Type II error. A small $p$-value measures incompatibility of the observed statistic with the null, not the posterior probability that the null is true.\n\\NamedDefinition{16B}{Definition}{A statistic $T(X)$ is sufficient for $\\theta$ if the conditional law of the full data given $T$ does not depend on $\\theta$. The factorization criterion writes $f_\\theta(x)=g_\\theta(T(x))h(x)$.}\n\\Example{7A}{For iid Bernoulli$(p)$ observations, $\\prod p^{x_i}(1-p)^{1-x_i}=p^{\\sum x_i}(1-p)^{n-\\sum x_i}$, so $T=\\sum X_i$ is sufficient. It is also the natural basis for exact binomial tests and intervals.}\nIf $X_i$ are iid with mean $\\mu$ and variance $0<\\sigma^2<\\infty$, the central limit theorem gives $\\sqrt n(\\bar X_n-\\mu)/\\sigma\\Rightarrow N(0,1)$. Slutsky permits replacing $\\sigma$ by a consistent estimator. The approximation concerns distributions, not pointwise density equality.\n\\Caution{Multiple testing inflates familywise error. Bonferroni controls it by testing each of $m$ claims at level $\\alpha/m$, regardless of dependence.}\n\\textbf{Conjugacy and decision rules.}\nWith $a,b>0$ and conditionally independent Bernoulli trials, the prior $p\\sim\\operatorname{Beta}(a,b)$ updates after $s$ successes and $f$ failures to $\\operatorname{Beta}(a+s,b+f)$. For $s+f>0$, its mean is a weighted average of prior mean and sample proportion.\n\\Worked{W6C [PRB-E2]}{posterior prediction}{Under the beta--Bernoulli model, find the probability the next trial succeeds.}{\\Method{Integrate the Bernoulli success probability} against the posterior: $\\mathbb P(X_{n+1}=1\\mid x)=\\mathbb E[p\\mid x]=(a+s)/(a+b+n)$.}\nFor loss $L(\\theta,a)$, a Bayes action minimizes posterior expected loss. Squared error chooses posterior mean; absolute error chooses a posterior median; zero-one loss on a discrete parameter chooses a posterior mode. These conclusions follow by optimizing the conditional risk, not by naming a favorite estimator.\n\\TaggedStatement{theorem}{Theorem}{16C}{Neyman--Pearson: for a simple null versus simple alternative, a likelihood-ratio threshold gives a most powerful test; randomize on the threshold boundary when exact size is required.}\n\\Caution{A prior is part of the model. Report sensitivity when plausible prior choices materially change the posterior or action.}\n\\Topic[6e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T6 Q1}}{Shift and rescale}{A statistic $T$ has mean $4$ and variance $2$. Find the mean and variance of $S=1T+2$.}{\\Method{Constants shift means only.} Then $E[S]=6$ and $\\operatorname{Var}(S)=2$. A check is to center $S$ first: $S-E[S]=1(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{\\HighlightTag{exercise}{T6 Q2}}{Unbiased average}{Independent values $X_1,\\ldots,X_{3}$ have common mean $\\mu$ and variance $5$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $5\\cdot3$. Dividing the sum by $3$ divides the variance by $3^2$, so the standard error is $\\sqrt{5/3}$. \\HighlightTag{check}{The mean remains} unbiased by linearity.}\n\\Worked{\\HighlightTag{paper}{Final Q6.3}}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $6$ and bias $3$ or with unbiased $U$ of variance $19$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=6+3^2=15$ and $\\operatorname{MSE}(U)=19$. Thus \\Result{$T$} has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{\\HighlightTag{exercise}{T6 Q4}}{Shift and rescale}{A statistic $T$ has mean $7$ and variance $5$. Find the mean and variance of $S=4T+5$.}{\\Method{Constants shift means only.} Then $E[S]=33$ and $\\operatorname{Var}(S)=80$. A check is to center $S$ first: $S-E[S]=4(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{\\HighlightTag{test}{Test Q6.5}}{Unbiased average}{Independent values $X_1,\\ldots,X_{2}$ have common mean $\\mu$ and variance $8$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $8\\cdot2$. Dividing the sum by $2$ divides the variance by $2^2$, so the standard error is $\\sqrt{8/2}$. \\HighlightTag{check}{The mean remains} unbiased by linearity.}\n\\Worked{\\HighlightTag{example}{Eg. 6.6}}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $9$ and bias $1$ or with unbiased $U$ of variance $13$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=9+1^2=10$ and $\\operatorname{MSE}(U)=13$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{\\HighlightTag{exercise}{T6 Q7}}{Shift and rescale}{A statistic $T$ has mean $10$ and variance $4$. Find the mean and variance of $S=2T+4$.}{\\Method{Constants shift means only.} Then $E[S]=24$ and $\\operatorname{Var}(S)=16$. A check is to center $S$ first: $S-E[S]=2(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{R6.8}{Unbiased average}{Independent values $X_1,\\ldots,X_{5}$ have common mean $\\mu$ and variance $11$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $11\\cdot5$. Dividing the sum by $5$ divides the variance by $5^2$, so the standard error is $\\sqrt{11/5}$. The mean remains unbiased by linearity.}\n\\Worked{\\HighlightTag{paper}{Final Q6.9}}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $12$ and bias $4$ or with unbiased $U$ of variance $30$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=12+4^2=28$ and $\\operatorname{MSE}(U)=30$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{\\HighlightTag{exercise}{T6 Q10}}{Shift and rescale}{A statistic $T$ has mean $13$ and variance $3$. Find the mean and variance of $S=5T+3$.}{\\Method{Constants shift means only.} Then $E[S]=68$ and $\\operatorname{Var}(S)=75$. A check is to center $S$ first: $S-E[S]=5(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{\\HighlightTag{test}{Test Q6.11}}{Unbiased average}{Independent values $X_1,\\ldots,X_{4}$ have common mean $\\mu$ and variance $14$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $14\\cdot4$. Dividing the sum by $4$ divides the variance by $4^2$, so the standard error is $\\sqrt{14/4}$. The mean remains unbiased by linearity.}\n\\Worked{\\HighlightTag{example}{Eg. 6.12}}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $15$ and bias $2$ or with unbiased $U$ of variance $24$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=15+2^2=19$ and $\\operatorname{MSE}(U)=24$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Topic[6f]{Method checks}\n\\Worked{\\HighlightTag{exercise}{T6 Q13}}{Shift and rescale}{A statistic $T$ has mean $16$ and variance $2$. Find the mean and variance of $S=3T+2$.}{\\Method{Constants shift means only.} Then $E[S]=50$ and $\\operatorname{Var}(S)=18$. A check is to center $S$ first: $S-E[S]=3(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{R6.14}{Unbiased average}{Independent values $X_1,\\ldots,X_{3}$ have common mean $\\mu$ and variance $17$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $17\\cdot3$. Dividing the sum by $3$ divides the variance by $3^2$, so the standard error is $\\sqrt{17/3}$. The mean remains unbiased by linearity.}\n\\Worked{R6.15}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $18$ and bias $5$ or with unbiased $U$ of variance $47$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=18+5^2=43$ and $\\operatorname{MSE}(U)=47$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{R6.16}{Shift and rescale}{A statistic $T$ has mean $19$ and variance $5$. Find the mean and variance of $S=1T+5$.}{\\Method{Constants shift means only.} Then $E[S]=24$ and $\\operatorname{Var}(S)=5$. A check is to center $S$ first: $S-E[S]=1(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{R6.17}{Unbiased average}{Independent values $X_1,\\ldots,X_{2}$ have common mean $\\mu$ and variance $20$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $20\\cdot2$. Dividing the sum by $2$ divides the variance by $2^2$, so the standard error is $\\sqrt{20/2}$. The mean remains unbiased by linearity.}\n\\Worked{R6.18}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $21$ and bias $3$ or with unbiased $U$ of variance $33$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=21+3^2=30$ and $\\operatorname{MSE}(U)=33$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{R6.19}{Shift and rescale}{A statistic $T$ has mean $22$ and variance $4$. Find the mean and variance of $S=4T+4$.}{\\Method{Constants shift means only.} Then $E[S]=92$ and $\\operatorname{Var}(S)=64$. A check is to center $S$ first: $S-E[S]=4(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{R6.20}{Unbiased average}{Independent values $X_1,\\ldots,X_{5}$ have common mean $\\mu$ and variance $23$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $23\\cdot5$. Dividing the sum by $5$ divides the variance by $5^2$, so the standard error is $\\sqrt{23/5}$. The mean remains unbiased by linearity.}\n\\Worked{R6.21}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $24$ and bias $1$ or with unbiased $U$ of variance $27$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=24+1^2=25$ and $\\operatorname{MSE}(U)=27$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{R6.22}{Shift and rescale}{A statistic $T$ has mean $25$ and variance $3$. Find the mean and variance of $S=2T+3$.}{\\Method{Constants shift means only.} Then $E[S]=53$ and $\\operatorname{Var}(S)=12$. A check is to center $S$ first: $S-E[S]=2(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\Worked{R6.23}{Unbiased average}{Independent values $X_1,\\ldots,X_{4}$ have common mean $\\mu$ and variance $26$. Find the standard error of their mean.}{\\Method{Independence removes covariances.} The variance of their sum is $26\\cdot4$. Dividing the sum by $4$ divides the variance by $4^2$, so the standard error is $\\sqrt{26/4}$. The mean remains unbiased by linearity.}\n\\Worked{R6.24}{Compare estimators}{Estimate $\\theta$ with $T$ of variance $27$ and bias $4$ or with unbiased $U$ of variance $48$.}{\\Method{Compare squared-error risk.} One has $\\operatorname{MSE}(T)=27+4^2=43$ and $\\operatorname{MSE}(U)=48$. Thus $T$ has smaller mean squared error here despite its nonzero bias. This comparison uses the stated loss.}\n\\Worked{R6.25}{Shift and rescale}{A statistic $T$ has mean $28$ and variance $2$. Find the mean and variance of $S=5T+2$.}{\\Method{Constants shift means only.} Then $E[S]=142$ and $\\operatorname{Var}(S)=50$. A check is to center $S$ first: $S-E[S]=5(T-E[T])$. Squaring the centered scale factor explains the variance transformation.}\n\\HighlightTag{check}{Check.} An unbiased estimator has the correct expectation across repeated samples. It can still vary substantially from sample to sample. Attach the variance or standard error to any comparison, and state whether the intended guarantee is exact or asymptotic.\n\\HighlightTag{check}{Final check.} Keep the sample size visible. Variance describes the statistic across repeated samples. A single observed estimate cannot reveal its own bias.\n\\SheetColumnBreak\n\\SectionGroup{applications}\n\\SourceBlock{DSP-F}{Chapter 7: Discrete structures}\n\\Topic[7a]{Counting toolkit}\n\\Identity{Binomial theorem}{(x+y)^n=\\sum_{k=0}^n\\binom nkx^ky^{n-k}}\n\\Identity{Vandermonde}{\\sum_k\\binom rk\\binom s{n-k}=\\binom{r+s}{n}\\quad(r,s,n\\in\\mathbb N_0;\\ \\binom ab=0\\text{ outside }0\\le b\\le a)}\n\\Identity{Inclusion--exclusion}{\\left|\\bigcup_{i=1}^nA_i\\right|=\\sum_{\\varnothing\\ne I\\subseteq[n]}(-1)^{|I|+1}\\left|\\bigcap_{i\\in I}A_i\\right|}\nFor $n\\ge0,k\\ge1$, stars and bars gives $\\binom{n+k-1}{k-1}$ nonnegative solutions of $\\sum x_i=n$. Positive solutions number $\\binom{n-1}{k-1}$ when $n\\ge k$, otherwise zero. Shift lower bounds and check the remaining total.\n\\Worked{W7 [DSP-F]}{bounded compositions}{Count solutions of $x_1+x_2+x_3=12$ with $0\\le x_i\\le5$.}{Unrestricted count is $\\binom{14}{2}=91$. If $x_i\\ge6$, \\Method{shift that coordinate} to leave total $6$, giving $\\binom82=28$ for each of three events. Two coordinates at least $6$ force the unique remainder total $0$, so each pair contributes $1$; three are impossible. Answer $91-3(28)+3=10$.}\n\\Alternative{generating function}{Extract $[z^{12}](1+z+\\cdots+z^5)^3=[z^{12}](1-z^6)^3(1-z)^{-3}$. The same alternating coefficients encode inclusion--exclusion.}\n\\Topic[7b]{Graphs and trees}\n\\TaggedStatement{theorem}{Theorem}{17}{For a finite graph $G=(V,E)$, $\\sum_{v\\in V}\\operatorname{deg}(v)=2|E|$.}\n\\TaggedStatement{corollary}{Corollary}{17.1}{In a finite graph, the number of odd-degree vertices is even.}\n\\TaggedStatement{theorem}{Theorem}{18}{For a finite nonempty simple graph, the following are equivalent: connected and acyclic; connected with $|V|-1$ edges; acyclic with $|V|-1$ edges; a unique simple path joins every pair.}\n\\Proof{The singleton is the base case. A tree with at least two vertices has a leaf; \\Method{delete it and induct} for the edge count. Adding any missing edge creates a cycle, while removing any edge disconnects.}\n\\Example{8}{Every tree with at least two vertices has at least two leaves: take a longest simple path. An endpoint with another neighbor would extend the path; a neighbor already on the path would create a cycle.}\n\\Topic[7c]{Linear recurrences}\nFor a genuine order-$k$ recurrence $a_n=c_1a_{n-1}+\\cdots+c_ka_{n-k}$ with $c_k\\ne0$, solve $r^k-c_1r^{k-1}-\\cdots-c_k=0$. A nonzero root $r$ of multiplicity $m$ contributes $(A_0+\\cdots+A_{m-1}n^{m-1})r^n$; zero roots require separate transient handling.\n\\Question{8}{DSP-F}{Solve $a_n=4a_{n-1}-4a_{n-2}+2^n$, $a_0=0$, $a_1=1$.}\n\\QuestionPart{a}{resonant recurrence}{DSP-F}{Find the general form.}{The characteristic polynomial is $(r-2)^2$, so $a_n^{(h)}=(A+Bn)2^n$. Since the forcing $2^n$ \\KeyTerm{resonates with multiplicity two}, try $a_n^{(p)}=Cn^2 2^n$. Substitution gives $2C\\,2^n=2^n$, hence $C=1/2$.}\n\\Continuation{Q8 [DSP-F]}\\QuestionPart{b}{initial data}{DSP-F}{Determine constants.}{$a_0=A=0$. Then $a_1=(B+1/2)2=1$, so $B=0$. Therefore \\Result{$a_n=n^2 2^{n-1}$}. Directly check both initial values and one recurrence index.}\n\\Topic[7d]{Generating functions and graph algorithms}\nFor a sequence $(a_n)$, the ordinary generating function $A(z)=\\sum_{n\\ge0}a_nz^n$ turns shifts into multiplication: $\\sum_{n\\ge1}a_{n-1}z^n=zA(z)$. Solve the resulting algebraic equation, incorporate initial terms, then extract coefficients using known expansions or partial fractions.\n\\Example{8A}{If $F_0=0,F_1=1,F_n=F_{n-1}+F_{n-2}$, then $F(z)=z+zF(z)+z^2F(z)$, hence $F(z)=z/(1-z-z^2)$. Factoring yields Binet's formula after coefficient extraction. The formal-power-series derivation does not require analytic convergence.}\nBreadth-first search on an unweighted graph explores vertices by nondecreasing distance and gives shortest paths. Depth-first search exposes discovery/finish structure and cycles. On a finite graph with nonnegative weights, a vertex settled by Dijkstra has final distance; every finite tentative label is a discovered path length, while unreached labels are $\\infty$.\n\\TaggedStatement{remark}{Invariant}{18A}{At each Dijkstra step, every settled vertex has its true shortest-path distance, and every finite tentative label is the length of a discovered path.}\n\\Caution{\\Pitfall{Negative edges invalidate the greedy finalization step.} A negative cycle reachable from the source means no finite shortest path to vertices reachable beyond it.}\n\\textbf{Posets, matchings, and flows.}\nIn a finite poset, a chain consists of mutually comparable elements and an antichain of mutually incomparable elements. A linear extension is a total order respecting the partial order. Topological sorting constructs one by repeatedly deleting a minimal element; a directed cycle is precisely the obstruction.\n\\TaggedStatement{theorem}{Theorem}{18B}{Hall's theorem: a finite bipartite graph with left part $L$ has a matching saturating $L$ iff $|N(S)|\\ge|S|$ for every $S\\subseteq L$.}\nNecessity follows because distinct matched neighbors of $S$ lie in $N(S)$. For sufficiency, augmenting-path algorithms either enlarge the matching or expose a deficient set; this is the algorithmic certificate. For counting perfect matchings, existence alone gives no enumeration formula.\nNetwork flow uses capacity constraints $0\\le f(e)\\le c(e)$ and conservation at internal vertices. The value equals net outflow from the source. Max-flow/min-cut states that the maximum value equals the minimum cut capacity; residual paths certify whether more flow can be sent.\n\\Worked{W8A [DSP-F]}{double counting}{Prove $\\sum_{k=0}^n k\\binom nk=n2^{n-1}$.}{Count pairs $(S,x)$ with $S\\subseteq[n]$ and $x\\in S$. By set size, the count is the left side. By \\Method{choosing $x$ first} and then any subset of the other $n-1$ elements, it is $n2^{n-1}$.}\n\\Caution{When double counting, define one finite set of objects and prove both expressions count every object exactly once.}\n\\textbf{Partitions and asymptotic counting.}\nThe exponential generating function $A(z)=\\sum a_nz^n/n!$ suits labeled structures. If a labeled object is an unordered set of connected components counted by $C(z)$, the exponential formula often gives $A(z)=\\exp C(z)$. Ordinary and exponential generating functions encode different combinatorial products.\n\\TaggedStatement{theorem}{Theorem}{18C}{Stirling's approximation: $n!\\sim\\sqrt{2\\pi n}(n/e)^n$. Hence $\\binom{2n}{n}\\sim4^n/\\sqrt{\\pi n}$.}\n\\Example{8C}{For $n,k\\ge0$, the number of surjections $[n]\\to[k]$ is $\\sum_{j=0}^k(-1)^j\\binom kj(k-j)^n=k!S(n,k)$, with $0^0=1$. Inclusion--exclusion removes maps missing target values; the second form partitions the domain into $k$ nonempty fibers, then labels them.}\nFor integer partitions $p(n)$, $\\sum_{n\\ge0}p(n)z^n=\\prod_{m\\ge1}(1-z^m)^{-1}$: the factor for part size $m$ chooses its multiplicity. Restricting to distinct parts replaces it by $1+z^m$.\n\\Worked{W8C [DSP-F]}{recurrence extraction}{If $A(z)=1/(1-2z-z^2)$, derive a recurrence.}{Multiplying gives $(1-2z-z^2)\\sum a_nz^n=1$. \\Method{Coefficient comparison} yields $a_0=1$, $a_1=2$, and $a_n=2a_{n-1}+a_{n-2}$ for $n\\ge2$.}\n\\Caution{An asymptotic equivalence $a_n\\sim b_n$ controls the ratio, not the difference. It need not justify rounding for small $n$.}\n\\Topic[7e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T7 Q1}}{Bit strings}{How many length-$4$ bit strings contain exactly $2$ ones?}{\\Method{Choose the occupied positions.} The choice is $\\binom{4}{2}=6$. Each positional subset gives exactly one string. Counting ordered selections first would give the same result after division by $2!$.}\n\\Worked{\\HighlightTag{exercise}{T7 Q2}}{Tree edge count}{A forest has $5$ vertices and $3$ connected components. How many edges does it contain?}{\\Method{Sum over the tree components.} If the component sizes are $v_i$, each contributes $v_i-1$. The total is $\\sum v_i-3=5-3=2$. If the edge count is greater, at least one component contains a cycle.}\n\\Worked{\\HighlightTag{paper}{Final Q7.3}}{Solve an arithmetic recurrence}{Let $b_0=3$ and $b_{i+1}=b_i+4$. Find $b_{6}$.}{\\Method{Count how many increments occur.} Induction gives \\Result{$b_i=3+4i$} for every $i\\ge0$. Thus $b_{6}=27$. Substituting the expression into the recurrence and checking the $i=0$ value prove it is the unique sequence.}\n\\Worked{\\HighlightTag{exercise}{T7 Q4}}{Bit strings}{How many length-$7$ bit strings contain exactly $5$ ones?}{\\Method{Choose the occupied positions.} The choice is $\\binom{7}{5}=21$. Each positional subset gives exactly one string. Counting ordered selections first would give the same result after division by $5!$.}\n\\Worked{\\HighlightTag{test}{Test Q7.5}}{Tree edge count}{A forest has $8$ vertices and $2$ connected components. How many edges does it contain?}{\\Method{Sum over the tree components.} If the component sizes are $v_i$, each contributes $v_i-1$. The total is $\\sum v_i-2=8-2=6$. If the edge count is greater, at least one component contains a cycle.}\n\\Worked{\\HighlightTag{example}{Eg. 7.6}}{Solve an arithmetic recurrence}{Let $b_0=1$ and $b_{i+1}=b_i+3$. Find $b_{9}$.}{\\Method{Count how many increments occur.} Induction gives $b_i=1+3i$ for every $i\\ge0$. Thus $b_{9}=28$. Substituting the expression into the recurrence and checking the $i=0$ value prove it is the unique sequence.}\n\\Worked{\\HighlightTag{exercise}{T7 Q7}}{Bit strings}{How many length-$10$ bit strings contain exactly $4$ ones?}{\\Method{Choose the occupied positions.} The choice is $\\binom{10}{4}=210$. Each positional subset gives exactly one string. Counting ordered selections first would give the same result after division by $4!$.}\n\\Worked{R7.8}{Tree edge count}{A forest has $11$ vertices and $5$ connected components. How many edges does it contain?}{\\Method{Sum over the tree components.} If the component sizes are $v_i$, each contributes $v_i-1$. The total is $\\sum v_i-5=11-5=6$. If the edge count is greater, at least one component contains a cycle.}\n\\Topic[7f]{Method checks}\n\\Worked{\\HighlightTag{paper}{Final Q7.9}}{Solve an arithmetic recurrence}{Let $b_0=4$ and $b_{i+1}=b_i+2$. Find $b_{12}$.}{\\Method{Count how many increments occur.} Induction gives $b_i=4+2i$ for every $i\\ge0$. Thus $b_{12}=28$. Substituting the expression into the recurrence and checking the $i=0$ value prove it is the unique sequence.}\n\\Worked{\\HighlightTag{exercise}{T7 Q10}}{Bit strings}{How many length-$13$ bit strings contain exactly $3$ ones?}{\\Method{Choose the occupied positions.} The choice is $\\binom{13}{3}=286$. Each positional subset gives exactly one string. Counting ordered selections first would give the same result after division by $3!$.}\n\\Worked{\\HighlightTag{test}{Test Q7.11}}{Tree edge count}{A forest has $14$ vertices and $4$ connected components. How many edges does it contain?}{\\Method{Sum over the tree components.} If the component sizes are $v_i$, each contributes $v_i-1$. The total is $\\sum v_i-4=14-4=10$. If the edge count is greater, at least one component contains a cycle.}\n\\Worked{\\HighlightTag{example}{Eg. 7.12}}{Solve an arithmetic recurrence}{Let $b_0=2$ and $b_{i+1}=b_i+5$. Find $b_{15}$.}{\\Method{Count how many increments occur.} Induction gives $b_i=2+5i$ for every $i\\ge0$. Thus $b_{15}=77$. Substituting the expression into the recurrence and checking the $i=0$ value prove it is the unique sequence.}\n\\Worked{\\HighlightTag{exercise}{T7 Q13}}{Bit strings}{How many length-$16$ bit strings contain exactly $2$ ones?}{\\Method{Choose the occupied positions.} The choice is $\\binom{16}{2}=120$. Each positional subset gives exactly one string. Counting ordered selections first would give the same result after division by $2!$.}\n\\Worked{R7.14}{Tree edge count}{A forest has $17$ vertices and $3$ connected components. How many edges does it contain?}{\\Method{Sum over the tree components.} If the component sizes are $v_i$, each contributes $v_i-1$. The total is $\\sum v_i-3=17-3=14$. If the edge count is greater, at least one component contains a cycle.}\n\\Worked{R7.15}{Solve an arithmetic recurrence}{Let $b_0=5$ and $b_{i+1}=b_i+4$. Find $b_{18}$.}{\\Method{Count how many increments occur.} Induction gives $b_i=5+4i$ for every $i\\ge0$. Thus $b_{18}=77$. Substituting the expression into the recurrence and checking the $i=0$ value prove it is the unique sequence.}\n\\Worked{R7.16}{Bit strings}{How many length-$19$ bit strings contain exactly $5$ ones?}{\\Method{Choose the occupied positions.} The choice is $\\binom{19}{5}=11628$. Each positional subset gives exactly one string. Counting ordered selections first would give the same result after division by $5!$.}\n\\Worked{R7.17}{Tree edge count}{A forest has $20$ vertices and $2$ connected components. How many edges does it contain?}{\\Method{Sum over the tree components.} If the component sizes are $v_i$, each contributes $v_i-1$. The total is $\\sum v_i-2=20-2=18$. If the edge count is greater, at least one component contains a cycle.}\n\\HighlightTag{check}{Check.} Test the recurrence at its base index before induction.\nA counting recurrence also needs valid boundary cases.\n\\HighlightTag{check}{Final check.} Check the base case. When components are counted, isolated vertices are singleton components. A walk may repeat an edge; a simple path cannot repeat a vertex.\n\\SheetColumnBreak\n\\SectionGroup{review}\n\\SourceBlock{ABS-G}{Chapter 8: Algebraic structures}\n\\Topic[8a]{Groups, quotients, and actions}\n\\NamedDefinition{19}{Group}{A group is a set $G$ with an associative product, identity $e$, and inverse $g^{-1}$ for each $g$. A subgroup $H\\le G$ is nonempty and closed under $xy^{-1}$. A normal subgroup satisfies $gHg^{-1}=H$ for all $g$, precisely the condition making coset multiplication well defined.}\n\\TaggedStatement{theorem}{Thm.}{20 (first isomorphism theorem)}{For a homomorphism $\\varphi:G\\to K$, the kernel is normal, the image is a subgroup, and $G/\\operatorname{ker}\\varphi\\cong\\operatorname{im}\\varphi$ via $g\\operatorname{ker}\\varphi\\mapsto\\varphi(g)$.}\n\\Proof{\\KeyTerm{Well-definedness}: $g\\operatorname{ker}\\varphi=g'\\operatorname{ker}\\varphi$ iff $g^{-1}g'\\in\\operatorname{ker}\\varphi$, iff $\\varphi(g)=\\varphi(g')$. The induced map is a homomorphism, surjective onto the image, and injective by the same equivalence.}\n\\Caution{Construct the quotient in order: raw cosets or equivalence classes, equivalence relation, quotient set, induced operation, well-definedness, then group structure. Do not multiply representatives before proving the result is representative-independent.}\nFor an action $G\\operatorname{acts\\ on} X$, stabilizer $G_x=\\{g:gx=x\\}$ and orbit $Gx=\\{gx:g\\in G\\}$. For finite $G$, orbit--stabilizer gives $|Gx|=[G:G_x]$; for finite $G$ and $X$, Burnside counts orbits:\n$|X/G|=\\sum_{g\\in G}|\\operatorname{Fix}(g)|/|G|$.\n\\Worked{W9 [ABS-G]}{Burnside}{How many colorings of the vertices of a square with $q$ colors are distinct under rotations?}{The identity fixes $q^4$. Rotations by $90^\\circ$ and $270^\\circ$ each force one color, contributing $q$ each. The $180^\\circ$ rotation has two vertex cycles, contributing $q^2$. \\Method{Average over four rotations}: $(q^4+q^2+2q)/4$.}\n\\Topic[8b]{Multivariable differential patterns}\nFor $f:\\mathbb R^n\\to\\mathbb R$, differentiability at $a$ means $f(a+h)=f(a)+Df(a)h+o(\\|h\\|)$. Partial derivatives at one point do not suffice. If $f\\in C^2$ near $a$, $\\nabla f(a)=0$, and the Hessian is nonsingular, positive definite gives a strict local minimum, negative definite a maximum, and indefinite a saddle.\n$D(g\\circ f)(a)=Dg(f(a))Df(a)$ and $(f\\circ\\gamma)'(t)=Df(\\gamma(t))\\gamma'(t)$.\n\\Topic[8c]{Case split and aligned derivation}\n\\Example{9}{For parameter $a$, solve $|x-a|\\le x+1$. Necessarily $x+1\\ge0$. Squaring is then safe:\n$(x-a)^2\\le(x+1)^2$ reduces to $-2(a+1)x\\le1-a^2$. For $a>-1$, get $x\\ge(a-1)/2$; for $a=-1$ all $x\\ge-1$ work; for $a<-1$, get $x\\le(a-1)/2$.\nIntersect every branch with $x\\ge-1$. At $a=-1$, the original inequality is equality for all $x\\ge-1$.}\n\\Topic[8d]{Symbols and final checks}\nBefore using a formula: identify hypotheses, domains, boundary cases, and zero denominators. Before ending a proof: bind every introduced variable, state the quantified conclusion, and separate necessity from sufficiency. \\Continuation{final checks}Before reporting a numerical result, retain exact form, check sign and scale, and test a simple special case. Cross-reference examples by \\HighlightTag{paper}{FND-A}, \\HighlightTag{paper}{CAL-C}, or concept label \\HighlightTag{term}{finite-net argument}; tags remain readable when PDF links are unavailable.\n\\SourceBlock{OPTIONAL}{Chapter 8 supplement: extension tools}\nIllustrative extensions, separate from the assessed scope selected by an actual manifest.\n\\HighlightTag{proposition}{Proposition.} A ring unit has a unique inverse: $b=b(ac)=(ba)c=c$. \\textbf{Rings and fields.}\nLet $R$ be a commutative ring with identity. An ideal $I\\subseteq R$ is an additive subgroup absorbing multiplication, so operations on $R/I$ are well-defined. Proper maximal ideals correspond to field quotients; proper prime ideals correspond to integral-domain quotients.\n\\TaggedStatement{theorem}{Theorem}{20A}{For integers $a,b$, there exist $x,y$ with $ax+by=\\gcd(a,b)$. Hence, for $n\\ge2$, $a$ is invertible modulo $n$ iff $\\gcd(a,n)=1$.}\n\\Proof{The Euclidean algorithm preserves the set of common divisors. \\Method{Back-substitution} expresses the final nonzero remainder as an integer combination. If $ax+ny=1$, then $ax\\equiv1\\pmod n$; conversely an inverse congruence rearranges to such a combination.}\n\\Example{9A}{Solve $14x\\equiv8\\pmod{30}$. Since $\\gcd(14,30)=2$ divides $8$, divide to $7x\\equiv4\\pmod{15}$. The inverse of $7$ modulo $15$ is $13$, so $x\\equiv52\\equiv7\\pmod{15}$, producing two residue classes modulo $30$: $7,22$.}\n\\textbf{Complex numbers and geometry.}\nWrite $z=re^{i\\theta}$ with $r=|z|$. Products multiply moduli and add arguments; $n$th roots of $re^{i\\theta}$ are $r^{1/n}e^{i(\\theta+2\\pi k)/n}$ for $k=0,\\ldots,n-1$. M\xF6bius maps $z\\mapsto(az+b)/(cz+d)$ with $ad-bc\\ne0$ send generalized circles to generalized circles.\n\\Caution{Arguments are defined modulo $2\\pi$. A chosen principal branch is discontinuous along a cut, and identities such as $\\operatorname{Log}(zw)=\\operatorname{Log}z+\\operatorname{Log}w$ need branch control.}\n\\textbf{Polynomials and field extensions.}\nFor $F[x]$, division by a nonzero polynomial works because its leading coefficient is invertible. Thus the Euclidean algorithm computes gcds, irreducibles are prime, and for nonconstant $p$, $F[x]/(p)$ is a field iff $p$ is irreducible. Over an algebraically closed field, irreducibles are linear; over $\\mathbb R$, they have degree one or two.\n\\Statement*{Theorem}{20B}{If $\\alpha$ is algebraic over $F$ with minimal polynomial $m_\\alpha$ of degree $d$, then $F(\\alpha)\\cong F[x]/(m_\\alpha)$ and $1,\\alpha,\\ldots,\\alpha^{d-1}$ is an $F$-basis.}\n\\Proof{Evaluation $F[x]\\to F(\\alpha)$ has kernel $(m_\\alpha)$ and image $F[\\alpha]$. \\Method{Division by $m_\\alpha$} reduces every expression to degree below $d$. Because the quotient is a field, $F[\\alpha]=F(\\alpha)$; independence follows from minimality.}\n\\Example{9B}{Over $\\mathbb Q$, $x^3-2$ is irreducible by the rational-root test, so $[\\mathbb Q(\\sqrt[3]2):\\mathbb Q]=3$. Every element is uniquely $a+b\\sqrt[3]2+c\\sqrt[3]4$.}\nThe tower law says $[K:F]=[K:E][E:F]$ for finite extensions $F\\subseteq E\\subseteq K$. Therefore intermediate degrees divide the total degree. This divisibility is necessary, not sufficient for existence of an intermediate field.\n\\Caution{A polynomial reducible over one field can be irreducible over a smaller field. Always state the coefficient field before applying a criterion.}\n\\textbf{Representations and character checks.}\nA finite-dimensional complex representation is a homomorphism $\\rho:G\\to\\operatorname{GL}(V)$. Its character $\\chi(g)=\\operatorname{tr}\\rho(g)$ is constant on conjugacy classes; equivalent representations have equal characters.\n\\TaggedStatement{theorem}{Theorem}{20C}{For a finite group and finite-dimensional complex representations, $\\langle\\chi,\\psi\\rangle=|G|^{-1}\\sum_{g\\in G}\\chi(g)\\overline{\\psi(g)}$ makes irreducible characters orthonormal. Multiplicity of irreducible $U$ in $V$ is $\\langle\\chi_V,\\chi_U\\rangle$.}\n\\Example{9C}{For the permutation action on a finite set $X$, the character value $\\chi(g)$ equals the number of points fixed by $g$: the representing matrix permutes the basis $e_x$, and diagonal ones occur exactly at fixed points. Averaging $\\chi$ recovers the number of orbits.}\nIf $G$ is finite, each $\\rho(g)$ has finite order, so its eigenvalues are roots of unity. Therefore character values are sums of roots of unity, not generally roots of unity themselves.\n\\Caution{State the group, field, generators, and action before interpreting a matrix or geometric symmetry.}\n\\Topic[8e]{Worked checks}\n\\Worked{\\HighlightTag{exercise}{T8 Q1}}{Additive order}{Find the order of $1$ in the additive group $\\mathbb Z/4\\mathbb Z$.}{\\Method{Find the least positive multiplier yielding zero.} The condition is $4\\mid t1$. Divide both by their greatest common divisor $1$; the reduced coprime coefficient gives least $t=4$. This is additive order and uses repeated addition.}\n\\Worked{\\HighlightTag{exercise}{T8 Q2}}{Units modulo a square}{Determine whether $5$ is a unit modulo $25$.}{\\Method{Use the gcd criterion.} \\HighlightTag{check}{The gcd} is $5>1$, so there is no multiplicative inverse. If there were, every multiple $5x$ would be congruent to one despite being divisible by $5$. In this ring the same nonzero element also squares to zero.}\n\\Worked{\\HighlightTag{paper}{Final Q8.3}}{Remainder theorem}{Find the remainder of $x^2+3x+4$ on division by $x-6$.}{\\Method{Evaluate at the root of the divisor.} The remainder is constant and equals \\Result{$6^2+3\\cdot6+4=58$}. Evaluating at the divisor's root eliminates the unknown quotient. This avoids expanding or solving for the quotient.}\n\\Worked{\\HighlightTag{exercise}{T8 Q4}}{Additive order}{Find the order of $4$ in the additive group $\\mathbb Z/7\\mathbb Z$.}{\\Method{Find the least positive multiplier yielding zero.} The condition is $7\\mid t4$. Divide both by their greatest common divisor $1$; the reduced coprime coefficient gives least $t=7$. This is additive order and uses repeated addition.}\n\\Worked{\\HighlightTag{test}{Test Q8.5}}{Units modulo a square}{Determine whether $8$ is a unit modulo $64$.}{\\Method{Use the gcd criterion.} \\HighlightTag{check}{The gcd} is $8>1$, so there is no multiplicative inverse. If there were, every multiple $8x$ would be congruent to one despite being divisible by $8$. In this ring the same nonzero element also squares to zero.}\n\\Worked{\\HighlightTag{example}{Eg. 8.6}}{Remainder theorem}{Find the remainder of $x^2+1x+3$ on division by $x-9$.}{\\Method{Evaluate at the root of the divisor.} The remainder is constant and equals $9^2+1\\cdot9+3=93$. Evaluating at the divisor's root eliminates the unknown quotient. This avoids expanding or solving for the quotient.}\n\\Worked{\\HighlightTag{exercise}{T8 Q7}}{Additive order}{Find the order of $2$ in the additive group $\\mathbb Z/10\\mathbb Z$.}{\\Method{Find the least positive multiplier yielding zero.} The condition is $10\\mid t2$. Divide both by their greatest common divisor $2$; the reduced coprime coefficient gives least $t=5$. This is additive order and uses repeated addition.}\n\\Worked{R8.8}{Units modulo a square}{Determine whether $11$ is a unit modulo $121$.}{\\Method{Use the gcd criterion.} The gcd is $11>1$, so there is no multiplicative inverse. If there were, every multiple $11x$ would be congruent to one despite being divisible by $11$. In this ring the same nonzero element also squares to zero.}\n\\Worked{\\HighlightTag{paper}{Final Q8.9}}{Remainder theorem}{Find the remainder of $x^2+4x+2$ on division by $x-12$.}{\\Method{Evaluate at the root of the divisor.} The remainder is constant and equals $12^2+4\\cdot12+2=194$. Evaluating at the divisor's root eliminates the unknown quotient. This avoids expanding or solving for the quotient.}\n\\Topic[8f]{Method checks}\n\\Worked{\\HighlightTag{exercise}{T8 Q10}}{Additive order}{Find the order of $5$ in the additive group $\\mathbb Z/13\\mathbb Z$.}{\\Method{Find the least positive multiplier yielding zero.} The condition is $13\\mid t5$. Divide both by their greatest common divisor $1$; the reduced coprime coefficient gives least $t=13$. This is additive order and uses repeated addition.}\n\\Worked{\\HighlightTag{test}{Test Q8.11}}{Units modulo a square}{Determine whether $14$ is a unit modulo $196$.}{\\Method{Use the gcd criterion.} The gcd is $14>1$, so there is no multiplicative inverse. If there were, every multiple $14x$ would be congruent to one despite being divisible by $14$. In this ring the same nonzero element also squares to zero.}\n\\Worked{\\HighlightTag{example}{Eg. 8.12}}{Remainder theorem}{Find the remainder of $x^2+2x+5$ on division by $x-15$.}{\\Method{Evaluate at the root of the divisor.} The remainder is constant and equals $15^2+2\\cdot15+5=260$. Evaluating at the divisor's root eliminates the unknown quotient. This avoids expanding or solving for the quotient.}\n\\Worked{\\HighlightTag{exercise}{T8 Q13}}{Additive order}{Find the order of $3$ in the additive group $\\mathbb Z/16\\mathbb Z$.}{\\Method{Find the least positive multiplier yielding zero.} The condition is $16\\mid t3$. Divide both by their greatest common divisor $1$; the reduced coprime coefficient gives least $t=16$. This is additive order and uses repeated addition.}\n\\Worked{R8.14}{Units modulo a square}{Determine whether $17$ is a unit modulo $289$.}{\\Method{Use the gcd criterion.} The gcd is $17>1$, so there is no multiplicative inverse. If there were, every multiple $17x$ would be congruent to one despite being divisible by $17$. In this ring the same nonzero element also squares to zero.}\n\\Worked{R8.15}{Remainder theorem}{Find the remainder of $x^2+5x+4$ on division by $x-18$.}{\\Method{Evaluate at the root of the divisor.} The remainder is constant and equals $18^2+5\\cdot18+4=418$. Evaluating at the divisor's root eliminates the unknown quotient. This avoids expanding or solving for the quotient.}\n\\Worked{R8.16}{Additive order}{Find the order of $1$ in the additive group $\\mathbb Z/19\\mathbb Z$.}{\\Method{Find the least positive multiplier yielding zero.} The condition is $19\\mid t1$. Divide both by their greatest common divisor $1$; the reduced coprime coefficient gives least $t=19$. This is additive order and uses repeated addition.}\n\\Worked{R8.17}{Units modulo a square}{Determine whether $20$ is a unit modulo $400$.}{\\Method{Use the gcd criterion.} The gcd is $20>1$, so there is no multiplicative inverse. If there were, every multiple $20x$ would be congruent to one despite being divisible by $20$. In this ring the same nonzero element also squares to zero.}\n\\Worked{R8.18}{Remainder theorem}{Find the remainder of $x^2+3x+3$ on division by $x-21$.}{\\Method{Evaluate at the root of the divisor.} The remainder is constant and equals $21^2+3\\cdot21+3=507$. Evaluating at the divisor's root eliminates the unknown quotient. This avoids expanding or solving for the quotient.}\n\\HighlightTag{check}{Check.} Before cancelling a factor, check which ring the equality lives in. An integral domain permits cancellation by a nonzero element; a quotient ring with zero divisors may fail this check. A unit can always be cancelled.\n",
  "mathematics-cheatsheet-preamble": "% Set these before loading the preamble when the manifest requires different native layout.\n\\providecommand{\\SheetLayout}{dense}\n\\newif\\ifSheetOpenBook\n\\newif\\ifSheetMultiColumn\n\\newcommand{\\SheetOpenBookName}{open-book}\n\\ifx\\SheetLayout\\SheetOpenBookName\n  \\SheetOpenBooktrue\n  \\newcommand{\\SheetColumns}{2}\n  \\newcommand{\\SheetBodyPointSize}{8}\n  \\providecommand{\\SheetLeftMargin}{9mm}\n  \\providecommand{\\SheetRightMargin}{9mm}\n  \\providecommand{\\SheetTopMargin}{9mm}\n  \\providecommand{\\SheetBottomMargin}{9mm}\n  \\providecommand{\\SheetColumnGap}{3.5mm}\n  \\providecommand{\\SheetHeaderBaseline}{4mm}\n  \\providecommand{\\SheetFooterBaseline}{4mm}\n  \\providecommand{\\SheetBodyLeading}{10}\n\\fi\n\\providecommand{\\SheetCompactFlow}{1}\n\\providecommand{\\SheetLeftMargin}{1.8mm}\n\\providecommand{\\SheetRightMargin}{1.8mm}\n\\providecommand{\\SheetTopMargin}{4mm}\n\\providecommand{\\SheetBottomMargin}{5.47mm}\n\\providecommand{\\SheetColumns}{4}\n\\providecommand{\\SheetBodyPointSize}{4}\n\\providecommand{\\SheetBodyLeading}{4.1}\n\\providecommand{\\SheetMathScriptPointSize}{\\fpeval{0.75*\\SheetBodyPointSize}}\n\\providecommand{\\SheetMathScriptScriptPointSize}{\\fpeval{0.6*\\SheetBodyPointSize}}\n\\providecommand{\\SheetColumnGap}{0.6mm}\n\\providecommand{\\SheetHeaderBaseline}{2mm}\n\\providecommand{\\SheetFooterBaseline}{1.6mm}\n\\providecommand{\\SheetNavigationGap}{1.5mm}\n\\providecommand{\\SheetNavigationPointSize}{\\SheetBodyPointSize}\n\\providecommand{\\SheetNavigationLeading}{\\SheetBodyLeading}\n\\providecommand{\\SheetOpeningLines}{3}\n\\usepackage[a4paper,left=\\SheetLeftMargin,right=\\SheetRightMargin,top=\\SheetTopMargin,bottom=\\SheetBottomMargin]{geometry}\n\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}\n\\renewcommand{\\familydefault}{\\rmdefault}\n\\usepackage{amsmath,amssymb,mathtools}\n% lmodern's omxlmex.fd selects lmex10 with sfixed*, which leaves large\n% operators and delimiters at 10pt in a 4pt document. Load that family once,\n% then restore an ordinary scalable shape. This changes font selection only;\n% it does not geometrically scale individual math objects.\n\\makeatletter\n\\input{omxlmex.fd}\n\\DeclareFontShape{OMX}{lmex}{m}{n}{<->lmex10}{}\n\\makeatother\n\\usepackage{multicol}\n\\usepackage{array,booktabs}\n\\usepackage{enumitem}\n\\usepackage{needspace}\n\\usepackage{xcolor}\n\\usepackage{soul}\n\\usepackage[normalem]{ulem}\n\\definecolor{SheetNavigation}{HTML}{233D57}\n\\definecolor{SheetStatement}{HTML}{0037B3}\n\\definecolor{SheetReasoning}{HTML}{006343}\n\\definecolor{SheetWarning}{HTML}{9C2500}\n\\definecolor{SheetHighlighttheorem}{HTML}{DCEAFF}\n\\definecolor{SheetHighlightlemma}{HTML}{ECDDFF}\n\\definecolor{SheetHighlightexercise}{HTML}{CCF0DB}\n\\definecolor{SheetHighlightterm}{HTML}{FFF0A8}\n\\definecolor{SheetHighlightpaper}{HTML}{F8DAE6}\n\\definecolor{SheetHighlightproposition}{HTML}{F8D2BF}\n\\definecolor{SheetHighlightcorollary}{HTML}{DCEAB9}\n\\definecolor{SheetHighlightremark}{HTML}{E3E8EF}\n\\definecolor{SheetHighlightexample}{HTML}{CBECF2}\n\\definecolor{SheetHighlighttest}{HTML}{D9DFFC}\n\\definecolor{SheetHighlightmethod}{HTML}{BFE9DD}\n\\definecolor{SheetHighlightcheck}{HTML}{FFDEB9}\n\\definecolor{SheetHighlightanswer}{HTML}{F4CDEB}\n\\definecolor{SheetInklemma}{HTML}{4F246E}\n\\definecolor{SheetInkexercise}{HTML}{004C35}\n\\definecolor{SheetInkterm}{HTML}{594200}\n\\definecolor{SheetInkpaper}{HTML}{741943}\n\\definecolor{SheetInkproposition}{HTML}{662600}\n\\definecolor{SheetInkcorollary}{HTML}{314500}\n\\definecolor{SheetInkremark}{HTML}{303849}\n\\definecolor{SheetInkexample}{HTML}{004457}\n\\definecolor{SheetInktest}{HTML}{30336B}\n\\definecolor{SheetInkmethod}{HTML}{004638}\n\\definecolor{SheetInkcheck}{HTML}{633300}\n\\definecolor{SheetInkanswer}{HTML}{602154}\n\\colorlet{SheetInktheorem}{SheetStatement}\n\\usepackage{tikz}\n\\usetikzlibrary{svg.path,arrows.meta,positioning}\n\\usepackage{eso-pic}\n\\usepackage{keyval}\n\\usepackage[hidelinks]{hyperref}\n\n% A derivative may preload \\ChatGPTLogo or set this portable text-asset path\n% before loading the preamble (for example, ../../templates/chatgpt-logo.tex).\n\\providecommand{\\ChatGPTLogoAsset}{chatgpt-logo.tex}\n\\makeatletter\n\\@ifundefined{ChatGPTLogo}{\\input{\\ChatGPTLogoAsset}}{}\n\\makeatother\n\n% Keep text and operators native-sized so dense pages remain inspectable without geometric distortion.\n\\newcommand{\\SheetBodyFont}{\\fontsize{\\SheetBodyPointSize}{\\SheetBodyLeading}\\selectfont}\n\\newcommand{\\SheetNavigationFont}{\\sffamily\\fontsize{\\SheetNavigationPointSize}{\\SheetNavigationLeading}\\selectfont}\n\\DeclareMathSizes{\\SheetBodyPointSize}{\\SheetBodyPointSize}{\\SheetMathScriptPointSize}{\\SheetMathScriptScriptPointSize}\n\\setlength{\\parindent}{0pt}\n\\setlength{\\parskip}{0pt}\n\\setlength{\\columnsep}{\\SheetColumnGap}\n\\setlength{\\columnseprule}{0pt}\n\\setlength{\\multicolsep}{0pt}\n% The package's exact \\Needspace page-goal probe can eject an almost empty\n% physical page inside multicols.  Its approximate lowercase form is the\n% multicol-safe heading guard used here.\n\\newcommand{\\SheetNeedspace}[1]{\\needspace{#1}}\n\\setlength{\\abovedisplayskip}{0.45pt}\n\\setlength{\\belowdisplayskip}{0.45pt}\n\\setlength{\\abovedisplayshortskip}{0.2pt}\n\\setlength{\\belowdisplayshortskip}{0.2pt}\n\\setlength{\\jot}{0.25pt}\n\\setlength{\\tabcolsep}{1.1pt}\n\\renewcommand{\\arraystretch}{0.9}\n\\setlist{nosep,leftmargin=7pt,labelsep=1pt,topsep=0pt,partopsep=0pt,parsep=0pt,itemsep=0pt}\n\\raggedcolumns\n\\emergencystretch=.8em\n\\pagestyle{empty}\n\n\\makeatletter\n\\def\\sheet@title{MHXXXX <Test name> Cheatsheet}\n\\def\\sheet@credit{}\n\\def\\sheet@disclaimer{}\n\\def\\sheet@publisher{}\n\\def\\sheet@logo{}\n\\def\\sheet@topnavigation{}\n\\def\\sheet@bottomnavigation{}\n\\newif\\ifsheet@furniture\n\\newif\\ifsheet@highlighting\n\\newcount\\sheet@keepdepth\n\\newbox\\sheet@highlightbox\n\\newdimen\\sheet@highlightdepth\n\\define@key{sheet}{title}{\\gdef\\sheet@title{#1}}\n\\define@key{sheet}{credit}{\\gdef\\sheet@credit{#1}}\n\\define@key{sheet}{disclaimer}{\\gdef\\sheet@disclaimer{#1}}\n\\define@key{sheet}{publisher}{\\gdef\\sheet@publisher{#1}}\n\\define@key{sheet}{logo}{\\gdef\\sheet@logo{#1}}\n\\define@key{sheet}{top-navigation}{\\gdef\\sheet@topnavigation{#1}}\n\\define@key{sheet}{bottom-navigation}{\\gdef\\sheet@bottomnavigation{#1}}\n\\newcommand{\\SheetSetup}[1]{\\setkeys{sheet}{#1}}\n\\newcommand{\\SheetFurniture}{%\n  \\ifsheet@furniture\\else\n  \\global\\sheet@furnituretrue\n  \\AddToShipoutPictureFG{%\n    \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{-\\SheetHeaderBaseline}){\\makebox[0pt][l]{\\SheetNavigationFont\\bfseries\\sheet@title}}}%\n    \\AtPageUpperLeft{\\put(\\LenToUnit{\\dimexpr\\paperwidth-\\SheetRightMargin\\relax},\\LenToUnit{-\\SheetHeaderBaseline}){\\makebox[0pt][r]{\\SheetNavigationFont\\raisebox{.45ex}[0pt][0pt]{\\sheet@logo}\\kern.7mm\\sheet@credit}}}%\n    \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{\\dimexpr-\\SheetHeaderBaseline-\\SheetNavigationGap\\relax}){\\makebox[0pt][l]{\\SheetNavigationFont\\sffamily\\bfseries\\sheet@topnavigation}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{\\SheetFooterBaseline}){\\makebox[0pt][l]{\\SheetNavigationFont\\sheet@disclaimer}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\dimexpr\\paperwidth/2\\relax},\\LenToUnit{\\SheetFooterBaseline}){\\makebox[0pt][c]{\\SheetNavigationFont\\thepage}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\dimexpr\\paperwidth-\\SheetRightMargin\\relax},\\LenToUnit{\\SheetFooterBaseline}){\\makebox[0pt][r]{\\SheetNavigationFont\\sheet@publisher}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{\\dimexpr\\SheetFooterBaseline+\\SheetNavigationGap\\relax}){\\makebox[0pt][l]{\\SheetNavigationFont\\itshape\\sheet@bottomnavigation}}}%\n  }%\n  \\fi\n}\n% Nested semantic wrappers reserve opening lines once and leave long reasoning breakable.\n\\newcommand{\\KeepBlock}[1]{%\n  \\begingroup\\par\n  \\ifnum\\sheet@keepdepth=0\\relax\\SheetNeedspace{\\SheetOpeningLines\\baselineskip}\\fi\n  \\advance\\sheet@keepdepth by1\\relax\n  #1%\n  \\par\\endgroup\n}\n\\newcommand{\\PassageHighlight}[2]{%\n  \\par\\begingroup\n  \\ifsheet@highlighting\n    \\noindent#2\\par\n  \\else\n    \\sheet@highlightingtrue\n    \\setbox\\sheet@highlightbox=\\vtop{%\n      \\hsize=\\linewidth\n      \\noindent{\\color{SheetInk#1}#2\\par}%\n      \\global\\sheet@highlightdepth=\\prevdepth\n    }%\n    \\setlength{\\fboxsep}{0pt}%\n    \\noindent\\colorbox{SheetHighlight#1}{\\box\\sheet@highlightbox}\\par\n    % Preserve the leading from the last line of the passage to the next line.\n    \\prevdepth=\\sheet@highlightdepth\n  \\fi\n  \\endgroup\n}\n\\newcommand{\\HighlightTag}[2]{%\n  \\leavevmode\\begingroup\n  \\ifsheet@highlighting\n    \\textbf{#2}%\n  \\else\n    \\sheet@highlightingtrue\n    \\setlength{\\fboxsep}{0pt}%\n    \\colorbox{SheetHighlight#1}{\\color{SheetInk#1}\\textbf{#2}}%\n  \\fi\n  \\endgroup\n}\n\\newcommand{\\SheetItemStart}{%\n  \\ifSheetOpenBook\n    \\par\\addvspace{2pt}\\SheetNeedspace{2\\baselineskip}%\n  \\else\n    \\ifhmode\\unskip\\space\\fi\n  \\fi\n}\n\\newcommand{\\SheetSolutionItem}[2]{%\n  \\ifnum\\SheetCompactFlow=1\\relax\n    \\SheetItemStart#1%\n  \\else\n    #2%\n  \\fi\n}\n\\newcommand{\\NamedDefinition}[3]{%\n  \\SheetItemStart\\phantomsection\\HighlightTag{term}{\\SheetRunIn{Def.~#1\\ (#2).}}\\ #3%\n}\n\\newcommand{\\NamedResult}[5]{%\n  \\SheetItemStart\\phantomsection\n  \\HighlightTag{#1}{\\SheetRunIn{#2~#3\\ (#4).}}%\n  \\begingroup\n    \\sethlcolor{SheetHighlight#1}\\color{SheetInk#1}\\ %\n    \\hl{#5}%\n  \\endgroup\n}\n\\makeatother\n\n\\newcommand{\\SourceRef}[1]{\\hyperlink{source:#1}{[\\textbf{#1}]}}\n\\newcommand{\\SourceItemRef}[3]{\\hyperref[#3]{\\textsf{\\textbf{#1~#2}}}}\n\\newcommand{\\ConceptRef}[1]{\\textbf{#1}}\n\\newcommand{\\SheetPageRef}[1]{p.\\,\\pageref*{#1}}\n\\newcommand{\\SheetMapItem}[2]{\\hyperlink{topic:#1}{\\textbf{#1} #2}}\n\\newcommand{\\SheetMap}[1]{\\par\\textbf{Map:}\\ #1\\par\\vspace{.2pt}\\hrule\\vspace{.2pt}}\n\\newcommand{\\MajorBlock}[2]{%\n  \\SheetNeedspace{12pt}\\par\\vspace{0.15pt}%\n  \\hypertarget{source:#1}{}\\hypertarget{topic:#1}{}%\n  {\\setlength{\\fboxsep}{0.35pt}\\colorbox{SheetNavigation}{\\parbox{\\dimexpr\\linewidth-2\\fboxsep\\relax}{\\color{white}\\sffamily\\bfseries\\SheetBodyFont #1\\enspace #2}}}%\n  \\par\\vspace{0.05pt}%\n}\n\\newcommand{\\SourceBlock}[2]{%\n  \\SheetNeedspace{8pt}\\par\\vspace{0.1pt}\\hypertarget{source:#1}{}\\hypertarget{topic:#1}{}%\n  {\\color{SheetNavigation}\\sffamily #1\\enspace\\bfseries #2}\\par\\vspace{-1.45pt}{\\color{SheetNavigation}\\rule{\\linewidth}{0.15pt}}\\par\\vspace{0.05pt}%\n}\n\\newcommand{\\Topic}[2][]{%\n  \\SheetNeedspace{11pt}\\par\\vspace{0.15pt}\\phantomsection%\n  \\if\\relax\\detokenize{#1}\\relax\\else\\hypertarget{topic:#1}{}\\fi%\n  {\\color{SheetNavigation}\\sffamily\\bfseries\\if\\relax\\detokenize{#1}\\relax\\else #1\\enspace\\fi #2}\\par\\vspace{-1.55pt}{\\color{SheetNavigation}\\rule{\\linewidth}{0.2pt}}\\par\\vspace{0.05pt}%\n}\n\\newcommand{\\SheetRunIn}[2][0.24pt]{%\n  \\textbf{\\renewcommand{\\ULthickness}{#1}\\uline{#2}}%\n}\n\\newcommand{\\DisplayStatementKind}[1]{#1}\n\\NewDocumentCommand{\\Statement}{s m m +m}{%\n  \\KeepBlock{\\IfBooleanT{#1}{\\color{SheetStatement}}%\n    \\phantomsection\\SheetRunIn[\\IfBooleanTF{#1}{0.40pt}{0.24pt}]{\\DisplayStatementKind{#2} #3.}\\ #4}%\n}\n\\newcommand{\\HighlightedStatement}[4]{%\n  \\PassageHighlight{#1}{\\phantomsection\\SheetRunIn[0.40pt]{\\DisplayStatementKind{#2} #3.}\\ #4}%\n}\n\\newcommand{\\TaggedStatement}[4]{%\n  \\KeepBlock{\\phantomsection\\HighlightTag{#1}{\\SheetRunIn[0.40pt]{\\DisplayStatementKind{#2} #3.}}\\ #4}%\n}\n\\NewDocumentCommand{\\FormalStatement}{s m m m m +m}{%\n  \\par{\\IfBooleanT{#1}{\\color{SheetStatement}}%\n    \\SheetRunIn[\\IfBooleanTF{#1}{0.40pt}{0.24pt}]{#2 #3}\\ \\SourceRef{#4}\\if\\relax\\detokenize{#5}\\relax.\\else\\ (\\textbf{#5}).\\fi\\ #6}\\par\n}\n\\newcommand{\\Assumption}[1]{\\par\\textbf{Assumption.}\\ #1\\par}\n\\newcommand{\\Proof}[1]{\\SheetSolutionItem{\\SheetRunIn{Pf.}\\ #1\\enspace$\\square$}{\\KeepBlock{\\SheetRunIn{Pf.}\\ #1\\hfill$\\square$}}}\n\\newcommand{\\ProofStep}[2]{\\ifhmode\\unskip\\space\\fi\\textbf{#1.}\\ #2\\ifnum\\SheetCompactFlow=0\\relax\\par\\fi}\n\\newcommand{\\Hypothesis}[1]{{\\color{SheetStatement}\\bfseries\\boldmath #1}}\n\\newcommand{\\Example}[2]{\\KeepBlock{\\phantomsection\\textbf{Eg. #1.}\\ #2}}\n\\newcommand{\\Exercise}[2]{\\KeepBlock{\\phantomsection\\textbf{Ex. #1.}\\ #2}}\n\\newcommand{\\Counterexample}[2]{\\KeepBlock{\\phantomsection\\textbf{Counterexample #1.}\\ #2}}\n\\newcommand{\\Correction}[1]{\\KeepBlock{\\textbf{Qualification/correction.}\\ #1}}\n\\newcommand{\\DisplayQuestionID}[1]{#1}\n\\newcommand{\\QuestionBadge}[1]{\\raisebox{.1ex}[0pt][0pt]{{\\color{SheetNavigation}\\setlength{\\fboxrule}{0.15pt}\\setlength{\\fboxsep}{0.15pt}\\fbox{\\rule{0pt}{.55ex}\\rule{.55ex}{0pt}}}}\\kern.3pt{\\sffamily\\bfseries\\DisplayQuestionID{#1}}}\n\\newcommand{\\Question}[3]{\\SheetNeedspace{11pt}\\par\\QuestionBadge{Q#1}\\ \\SourceRef{#2}\\ #3\\par}\n\\newcommand{\\QuestionPart}[5]{%\n  \\def\\SheetQuestionText{\\QuestionBadge{(#1)}\\ {\\sffamily\\bfseries #2}\\ \\SourceRef{#3}\\ #4\\ \\SheetRunIn{Sol.}\\ #5}%\n  \\SheetSolutionItem{\\SheetQuestionText}{\\SheetNeedspace{9pt}\\par\\SheetQuestionText\\par}%\n}\n\\newcommand{\\Worked}[4]{%\n  \\def\\SheetQuestionText{\\QuestionBadge{#1}\\ {\\sffamily\\bfseries #2.}\\ #3\\ \\SheetRunIn{Sol.}\\ #4}%\n  \\SheetSolutionItem{\\SheetQuestionText}{\\SheetNeedspace{9pt}\\par\\SheetQuestionText\\par}%\n}\n\\newcommand{\\Result}[1]{{\\color{SheetStatement}\\bfseries\\boldmath #1}}\n\\newcommand{\\Method}[1]{{\\color{SheetReasoning}\\bfseries\\boldmath #1}}\n\\NewDocumentCommand{\\KeyTerm}{s m}{%\n  \\IfBooleanTF{#1}{\\HighlightTag{term}{\\SheetRunIn{#2}}}{\\HighlightTag{term}{#2}}%\n}\n\\newcommand{\\Pitfall}[1]{{\\color{SheetWarning}\\bfseries\\boldmath #1}}\n\\newcommand{\\Conclusion}[1]{\\Result{#1}}\n\\newcommand{\\KeyFormula}[1]{\\textcolor{SheetStatement}{\\boxed{#1}}}\n\\newcommand{\\Alternative}[2]{\\par\\textbf{Alt. (#1).}\\ #2\\par}\n\\newcommand{\\Caution}[1]{\\par\\textbf{Caution.}\\ #1\\par}\n\\newcommand{\\Continuation}[1]{\\par\\textbf{#1 continued.}\\ }\n\\newcommand{\\ContinueInline}[1]{\\textbf{[#1 cont.]}\\ }\n\\newcommand{\\ContinueBlock}[1]{\\par\\SheetNeedspace{2\\baselineskip}\\textbf{[#1 cont.]}\\par}\n\\newcommand{\\Identity}[2]{\\par\\textbf{#1:}\\ $#2$\\par}\n\\newcommand{\\CompactTable}[1]{\\par\\begingroup\\centering\\SheetBodyFont\\renewcommand{\\arraystretch}{0.9}#1\\par\\endgroup}\n\\newcommand{\\ColumnEnd}[1]{\\par\\vspace{0.4pt}\\hfill\\textsf{\\bfseries [column #1 end]}\\par}\n\n\\newenvironment{CheatSheet}{\\SheetFurniture\\normalfont\\SheetBodyFont\\baselineskip=\\SheetBodyLeading pt\\lineskip=.15pt\\lineskiplimit=.1pt%\n  \\ifSheetOpenBook\\else\\spaceskip=.92pt plus .52pt minus .18pt\\xspaceskip=1pt plus .52pt minus .18pt\\fi\n  \\setlength{\\abovedisplayskip}{0.45pt}\\setlength{\\belowdisplayskip}{0.45pt}%\n  \\setlength{\\abovedisplayshortskip}{0.2pt}\\setlength{\\belowdisplayshortskip}{0.2pt}%\n  \\typeout{CHEATSHEET-BODY-PT=\\SheetBodyPointSize}%\n  \\typeout{CHEATSHEET-COLUMNS=\\SheetColumns}%\n  \\typeout{CHEATSHEET-LAYOUT=\\SheetLayout}%\n  \\ReportMathFonts%\n  \\ifnum\\SheetColumns>1\\relax\\SheetMultiColumntrue\\begin{multicols}{\\SheetColumns}\\fi\n}{\\ifSheetMultiColumn\\end{multicols}\\fi}\n\n\\newcommand{\\ReportMathFonts}{%\n  \\begingroup\\setbox0=\\hbox{$\\displaystyle\\sum_{i=1}^{n}x_i$}%\n  \\typeout{CHEATSHEET-TEXTFONT3=\\fontname\\textfont3}%\n  \\typeout{CHEATSHEET-SCRIPTFONT3=\\fontname\\scriptfont3}%\n  \\typeout{CHEATSHEET-SCRIPTSCRIPTFONT3=\\fontname\\scriptscriptfont3}%\n  \\endgroup}\n",
  "chatgpt-logo": "% OpenAI black monoblossom, transcribed without geometric alteration from\n% OpenAI-Logos-2025.zip/OpenAI-logos(new)/SVGs/OpenAI-black-monoblossom.svg.\n% Official download: https://cdn.openai.com/brand/OpenAI-Logos-2025.zip\n% Brand guidance: https://openai.com/brand/\n\\newcommand{\\ChatGPTLogo}{%\n  \\begin{tikzpicture}[baseline=(current bounding box.center),xscale=0.01388,yscale=-0.01388]\n    \\path[fill=black] svg {M304.246 294.611V249.028C304.246 245.189 305.687 242.309 309.044 240.392L400.692 187.612C413.167 180.415 428.042 177.058 443.394 177.058C500.971 177.058 537.44 221.682 537.44 269.182C537.44 272.54 537.44 276.379 536.959 280.218L441.954 224.558C436.197 221.201 430.437 221.201 424.68 224.558L304.246 294.611ZM518.245 472.145V363.224C518.245 356.505 515.364 351.707 509.608 348.349L389.174 278.296L428.519 255.743C431.877 253.826 434.757 253.826 438.115 255.743L529.762 308.523C556.154 323.879 573.905 356.505 573.905 388.171C573.905 424.636 552.315 458.225 518.245 472.141V472.145ZM275.937 376.182L236.592 353.152C233.235 351.235 231.794 348.354 231.794 344.515V238.956C231.794 187.617 271.139 148.749 324.4 148.749C344.555 148.749 363.264 155.468 379.102 167.463L284.578 222.164C278.822 225.521 275.942 230.319 275.942 237.039V376.186L275.937 376.182ZM360.626 425.122L304.246 393.455V326.283L360.626 294.616L417.002 326.283V393.455L360.626 425.122ZM396.852 570.989C376.698 570.989 357.989 564.27 342.151 552.276L436.674 497.574C442.431 494.217 445.311 489.419 445.311 482.699V343.552L485.138 366.582C488.495 368.499 489.936 371.379 489.936 375.219V480.778C489.936 532.117 450.109 570.985 396.852 570.985V570.989ZM283.134 463.99L191.486 411.211C165.094 395.854 147.343 363.229 147.343 331.562C147.343 294.616 169.415 261.509 203.48 247.593V356.991C203.48 363.71 206.361 368.508 212.117 371.866L332.074 441.437L292.729 463.99C289.372 465.907 286.491 465.907 283.134 463.99ZM277.859 542.68C223.639 542.68 183.813 501.895 183.813 451.514C183.813 447.675 184.294 443.836 184.771 439.997L279.295 494.698C285.051 498.056 290.812 498.056 296.568 494.698L417.002 425.127V470.71C417.002 474.549 415.562 477.429 412.204 479.346L320.557 532.126C308.081 539.323 293.206 542.68 277.854 542.68H277.859ZM396.852 599.776C454.911 599.776 503.37 558.513 514.41 503.812C568.149 489.896 602.696 439.515 602.696 388.176C602.696 354.587 588.303 321.962 562.392 298.45C564.791 288.373 566.231 278.296 566.231 268.224C566.231 199.611 510.571 148.267 446.274 148.267C433.322 148.267 420.846 150.184 408.37 154.505C386.775 133.392 357.026 119.958 324.4 119.958C266.342 119.958 217.883 161.22 206.843 215.921C153.104 229.837 118.557 280.218 118.557 331.557C118.557 365.146 132.95 397.771 158.861 421.283C156.462 431.36 155.022 441.437 155.022 451.51C155.022 520.123 210.682 571.466 274.978 571.466C287.931 571.466 300.407 569.549 312.883 565.228C334.473 586.341 364.222 599.776 396.852 599.776Z};\n  \\end{tikzpicture}%\n}\n"
};

// src/cheatsheet/canonical-template.ts
var canonicalTemplateIdentity = canonicalTemplateAssets.identity;
var contentSlot = "{{CONTENT}}";
var marker = "ACADEMIC-OS-CANONICAL-TEMPLATE";
var contentStart = "\n% ACADEMIC-OS-CONTENT-BEGIN\n";
var contentEnd = "\n% ACADEMIC-OS-CONTENT-END\n";
var historicalEnvelopes = [
  {
    // 4a7dabe43062db21fd8d1ad3b6a5e894b272fdc0
    id: "academic-os-cheatsheet/1",
    sha256: "7b9ac3038a6e6cfcb91e20e493d11afb6e7411545f4871bafe52d1ee3799f05a",
    dense: "e0f86bee146c2aaf490937f6267e71fb96fe0a2cc8c502b56627514e1b73929c",
    "open-book": "26829f70e65d4790eb898fa1ed4f7c0ead3852c8d1403e5e4ba1b8d0e6bd0135",
    denseContent: "standard"
  },
  {
    // c145f53390749e588ca0ca1ae937d0382c5bcc4e
    id: "academic-os-cheatsheet/2",
    sha256: "9cb91b29ec25f5e561a6a5e98e4f6a3e3c82ea9edab1c6f98414afa30931403f",
    dense: "57cfaaf3c3e949ab8a4714591dce40aba848210d27ad400382b81bbb6208d919",
    "open-book": "60a2252fa5c16f8fa8e0238d524356e08393dd3b5fea93c008d55fc486a8c758",
    denseContent: "finals"
  },
  {
    // a9f7563ede0ddae60771ecc935d67bea60631e7a
    id: "academic-os-cheatsheet/2",
    sha256: "4549af4091826b8185baa37dcdc57e84703622ab2322d1846f7b35436856c854",
    dense: "13f27f191f524131b68969c274aef57b3dd22f48bed340db392d6bc867c0bb98",
    "open-book": "1a30383c5f0d8d5f1eaaf769a03ec9f3d7599b7e69997bc5dddb2b3b1ba67c58",
    denseContent: "inline-finals"
  }
];
var denseColumnEdgeToleranceMm = 2;
function usesDenseFinals(template, mode) {
  return mode === "dense" && template.id !== void 0 && template.id !== "academic-os-cheatsheet/1";
}
var sample = String.raw`\SheetSetup{title={Module assessment cheatsheet}}
\Topic{Replace with the source topic}
\NamedDefinition{1}{lookup term}{Replace with the complete definition.}
\NamedResult{theorem}{Thm.}{2}{Recognizable name}{Replace with hypotheses and conclusion.}
\Proof{State the hypotheses. Use a \KeyTerm{decisive step} and justify the conclusion.}
\Worked{Q1}{Method choice}{Replace with the complete question.}{Identify the \KeyTerm{method cue}, carry out the reasoning and check the result.}`;
function canonicalCheatsheetTemplate(mode) {
  const preamble = canonicalTemplateAssets["mathematics-cheatsheet-preamble"].trimEnd();
  const finals = canonicalTemplateAssets["mathematics-cheatsheet-finals"].trimEnd();
  return canonicalTemplateAssets["mathematics-cheatsheet-authoring"].replace("{{LOCK}}", canonicalTemplateIdentity.sha256).replaceAll("{{MODE}}", mode).replace(
    "{{LOGO}}",
    () => canonicalTemplateAssets["chatgpt-logo"].trimEnd()
  ).replace(
    "{{PREAMBLE}}",
    () => mode === "dense" ? `${preamble}
${finals}` : preamble
  );
}
function renderCanonicalCheatsheetTemplate(mode) {
  return canonicalCheatsheetTemplate(mode).replace(
    contentSlot,
    () => mode === "dense" ? canonicalTemplateAssets["mathematics-cheatsheet-finals-specimen"].trimEnd() : sample
  );
}
function assertCanonicalCheatsheetTemplate(input) {
  if (!input.source.includes(marker)) {
    if (input.required)
      throw new Error(
        "Canonical cheatsheet template required; start with cheatsheet-tool template."
      );
    return { status: "legacy" };
  }
  const mode = input.constraints.mode;
  if (mode === void 0)
    throw new Error("Canonical cheatsheet template requires constraints.mode.");
  const start = input.source.indexOf(contentStart);
  const end = input.source.lastIndexOf(contentEnd);
  if (start < 0 || end < start + contentStart.length)
    throw new Error(
      "Canonical cheatsheet template bytes differ from the installed lock or declared mode."
    );
  const bodyStart = start + contentStart.length;
  const envelope = input.source.slice(0, bodyStart) + contentSlot + input.source.slice(end);
  const current = envelope === canonicalCheatsheetTemplate(mode);
  const digest2 = current || input.required ? void 0 : sha256(envelope);
  const historical = historicalEnvelopes.find(
    (entry) => entry[mode] === digest2
  );
  if (!current && historical === void 0)
    throw new Error(
      "Canonical cheatsheet template bytes differ from the installed lock or declared mode."
    );
  const body = input.source.slice(bodyStart, end);
  assertCanonicalCheatsheetContent(
    body,
    mode === "dense" ? historical?.denseContent ?? "inline-finals" : "standard"
  );
  if (body.includes("ACADEMIC-OS-"))
    throw new Error(
      "Canonical content must stay inside its single document envelope."
    );
  if (input.constraints.columns !== (mode === "dense" ? 4 : 2) || input.constraints.bodyPt.preferred !== (mode === "dense" ? 4 : 8) || input.constraints.bodyPt.floor !== (mode === "dense" ? 4 : 8) || input.constraints.color !== "color")
    throw new Error(
      "Canonical cheatsheet constraints differ from the fixed layout profile."
    );
  return historical === void 0 ? { status: "canonical", ...canonicalTemplateIdentity } : { status: "legacy", id: historical.id, sha256: historical.sha256 };
}

// src/cheatsheet/construction.ts
import { readFile as readFile2 } from "node:fs/promises";

// src/cheatsheet/exact-text.ts
import { readFile } from "node:fs/promises";

// src/cheatsheet/module-path.ts
import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
function isOutside(root, target) {
  const child = relative(root, target);
  return child === "" || child === ".." || child.startsWith(`..${sep}`) || isAbsolute(child);
}
async function resolveModuleFile(moduleRoot, path) {
  const root = resolve(moduleRoot);
  const target = resolve(root, path);
  if (isOutside(root, target)) {
    throw new Error(`${path} does not name a file inside the module folder.`);
  }
  const canonicalRoot = await realpath(root);
  const segments = relative(root, target).split(sep);
  let candidate = canonicalRoot;
  for (const [index, segment] of segments.entries()) {
    candidate = join(candidate, segment);
    const metadata = await lstat(candidate);
    if (metadata.isSymbolicLink()) {
      throw new Error(`${path} traverses a symbolic link.`);
    }
    if (index === segments.length - 1 && !metadata.isFile()) {
      throw new Error(`${path} does not name an ordinary file.`);
    }
  }
  const canonicalTarget = await realpath(candidate);
  if (isOutside(canonicalRoot, canonicalTarget)) {
    throw new Error(`${path} resolves outside the module folder.`);
  }
  return canonicalTarget;
}
async function resolveNewModuleDirectory(moduleRoot, path) {
  if (isAbsolute(path) || path.includes("\\") || path.split("/").some((part) => part === "" || part === "." || part === ".."))
    throw new Error(
      "Evidence directory must be a normalized module-relative path."
    );
  let candidate = await realpath(moduleRoot);
  const segments = path.split("/");
  for (const segment of segments.slice(0, -1)) {
    candidate = join(candidate, segment);
    const metadata = await lstat(candidate);
    if (metadata.isSymbolicLink() || !metadata.isDirectory())
      throw new Error(
        "Evidence directory traverses a symbolic link or non-directory."
      );
  }
  return join(candidate, segments.at(-1) ?? "");
}

// src/cheatsheet/exact-text.ts
function decodeCheatsheetText(bytes, name) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes
    );
  } catch {
    throw new Error(
      `${name} must contain valid UTF-8; replacement decoding is forbidden.`
    );
  }
}
async function readCheatsheetModuleText(moduleRoot, path) {
  const bytes = await readFile(await resolveModuleFile(moduleRoot, path));
  return {
    bytes,
    text: decodeCheatsheetText(bytes, path),
    sha256: sha256Bytes(bytes)
  };
}

// src/cheatsheet/construction.ts
function mapping(value, name) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`${name} must be a mapping.`);
  return value;
}
function digest(value, name) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value))
    throw new Error(`${name} must be a lowercase SHA-256 digest.`);
  return value;
}
function file(value, name) {
  const item = mapping(value, name);
  if (typeof item.path !== "string" || item.path.includes("\\") || item.path.split("/").some((segment) => segment === "" || segment === "." || segment === ".."))
    throw new Error(`${name}.path must be a normalized module-relative path.`);
  return { path: item.path, sha256: digest(item.sha256, `${name}.sha256`) };
}
function parseCheatsheetConstruction(value) {
  const construction = mapping(value, "authoring.construction");
  const recipe = file(construction.recipe, "authoring.construction.recipe");
  if (!Array.isArray(construction.inputs) || construction.inputs.length === 0)
    throw new Error("authoring.construction.inputs must name ordered inputs.");
  const paths = /* @__PURE__ */ new Set([recipe.path]);
  const inputs = construction.inputs.map((input, index) => {
    const parsed = file(input, `authoring.construction.inputs[${index}]`);
    if (paths.has(parsed.path))
      throw new Error(`Construction repeats ${parsed.path}.`);
    paths.add(parsed.path);
    return parsed;
  });
  return {
    recipe,
    inputs,
    baseTexSha256: digest(
      construction.base_tex_sha256,
      "authoring.construction.base_tex_sha256"
    ),
    outputTexSha256: digest(
      construction.output_tex_sha256,
      "authoring.construction.output_tex_sha256"
    )
  };
}
function constructionFor(authoring) {
  if (!("construction" in authoring) || authoring.construction === void 0)
    return void 0;
  if (authoring.kind !== "self-contained")
    throw new Error(
      "Construction provenance is only valid for self-contained authority."
    );
  const candidate = mapping(authoring.construction, "authoring.construction");
  return parseCheatsheetConstruction({
    ...candidate,
    base_tex_sha256: candidate.baseTexSha256,
    output_tex_sha256: candidate.outputTexSha256
  });
}
async function proveCheatsheetConstruction(moduleRoot, construction) {
  for (const input of [construction.recipe, ...construction.inputs]) {
    const bytes = await readFile2(
      await resolveModuleFile(moduleRoot, input.path)
    );
    if (sha256Bytes(bytes) !== input.sha256)
      throw new Error(
        `Construction input ${input.path} no longer matches its declared SHA-256.`
      );
  }
}
async function checkCheatsheetRegenerationCandidate(input) {
  if (!input.candidatePath.startsWith(".scratch/cheatsheets/") || input.candidatePath.split("/").some(
    (segment) => segment === "" || segment === "." || segment === ".."
  ) || input.candidatePath === input.authoring.path)
    throw new Error(
      "Regeneration candidate must be staged under .scratch/cheatsheets/; the authoritative release is never overwritten."
    );
  const release = await readFile2(
    await resolveModuleFile(input.moduleRoot, input.authoring.path)
  );
  const baseTexSha256 = sha256Bytes(release);
  if (baseTexSha256 !== input.authoring.sha256 || baseTexSha256 !== input.construction.baseTexSha256)
    throw new Error(
      "Authoritative release changed; reconcile its exact bytes before regeneration."
    );
  await proveCheatsheetConstruction(input.moduleRoot, input.construction);
  const candidate = await readFile2(
    await resolveModuleFile(input.moduleRoot, input.candidatePath)
  );
  decodeCheatsheetText(candidate, input.candidatePath);
  const candidateTexSha256 = sha256Bytes(candidate);
  if (candidateTexSha256 !== input.construction.outputTexSha256)
    throw new Error(
      "Staged candidate does not match construction output identity."
    );
  return {
    baseTexSha256,
    candidateTexSha256,
    review: "unreviewed",
    published: false
  };
}

// src/cheatsheet/coverage.ts
var columns = [
  "item_id",
  "source_id",
  "locator",
  "topic_id",
  "priority",
  "disposition",
  "artifact_locator",
  "note"
];
var cheatsheetCoverageHeader = columns.join(",");
var priorities = /* @__PURE__ */ new Set([
  "required",
  "high",
  "useful",
  "extension"
]);
var dispositions = /* @__PURE__ */ new Set([
  "verbatim",
  "condensed",
  "cross-reference",
  "excluded",
  "pending"
]);
function csvCells(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) {
    throw new Error("coverage contains an unterminated quoted cell.");
  }
  cells.push(cell);
  return cells;
}
function parseCheatsheetCoverage(input) {
  const lines = input.csv.split(/\r?\n/u).filter((line) => line.trim() !== "");
  const header = lines.shift();
  if (header === void 0 || csvCells(header).join(",") !== cheatsheetCoverageHeader) {
    throw new Error(`coverage header must be ${cheatsheetCoverageHeader}.`);
  }
  const ids = /* @__PURE__ */ new Set();
  return lines.map((line, index) => {
    const cells = csvCells(line);
    if (cells.length !== columns.length) {
      throw new Error(`coverage line ${index + 2} has ${cells.length} cells.`);
    }
    const [
      id,
      sourceId,
      locator,
      topicId,
      priority,
      disposition,
      artifact,
      note
    ] = cells;
    if (!id || ids.has(id)) {
      throw new Error(`coverage line ${index + 2} requires a unique item_id.`);
    }
    ids.add(id);
    if (!sourceId || !input.sourceIds.has(sourceId)) {
      throw new Error(`coverage item ${id} names an unknown source.`);
    }
    if (!locator || !topicId) {
      throw new Error(`coverage item ${id} requires locator and topic_id.`);
    }
    if (!priorities.has(priority)) {
      throw new Error(`coverage item ${id} has unknown priority.`);
    }
    if (!dispositions.has(disposition)) {
      throw new Error(`coverage item ${id} has unknown disposition.`);
    }
    if (priority === "required" && disposition === "excluded") {
      throw new Error(`required coverage item ${id} cannot be excluded.`);
    }
    if (disposition === "excluded" && !note) {
      throw new Error(`excluded coverage item ${id} requires a reason.`);
    }
    if (disposition !== "excluded" && disposition !== "pending" && !artifact) {
      throw new Error(
        `included coverage item ${id} requires artifact_locator.`
      );
    }
    return {
      id,
      sourceId,
      locator,
      topicId,
      priority,
      disposition,
      ...artifact ? { artifactLocator: artifact } : {},
      ...note ? { note } : {}
    };
  });
}

// src/cheatsheet/evidence.ts
import { readFile as readFile3 } from "node:fs/promises";

// src/cheatsheet/authoring.ts
async function provedText(root, path, digest2) {
  const read = await readCheatsheetModuleText(root, path);
  if (read.sha256 !== digest2)
    throw new Error(`${path} no longer matches its declared SHA-256.`);
  return read;
}
async function buildCheatsheetReleaseSource(input) {
  if (input.authoring.kind === "self-contained") {
    const read = await provedText(
      input.moduleRoot,
      input.authoring.path,
      input.authoring.sha256
    );
    const construction = constructionFor(input.authoring);
    if (construction !== void 0) {
      if (construction.outputTexSha256 !== read.sha256)
        throw new Error(
          "Construction output differs from the authoritative release."
        );
      await proveCheatsheetConstruction(input.moduleRoot, construction);
    }
    return {
      source: read.text,
      bytes: read.bytes,
      sha256: read.sha256,
      inputs: [input.authoring.path]
    };
  }
  const fragments = await Promise.all(
    input.authoring.fragments.map(async (fragment) => ({
      path: fragment.path,
      ...await provedText(input.moduleRoot, fragment.path, fragment.sha256)
    }))
  );
  const source = `${fragments.map(({ text: text2 }) => text2.trimEnd()).join("\n\n")}
`;
  const bytes = Buffer.from(source, "utf8");
  return {
    source,
    bytes,
    sha256: sha256Bytes(bytes),
    inputs: fragments.map(({ path }) => path)
  };
}

// src/cheatsheet/manifest-json.ts
import { readdir } from "node:fs/promises";
import { dirname } from "node:path";

// src/controls/strict-json.ts
var maximumControlBytes = 8 * 1024 * 1024;
function readModuleRecord(source) {
  try {
    if (new TextEncoder().encode(source).byteLength > maximumControlBytes)
      throw new Error(`JSON control exceeds ${maximumControlBytes} bytes.`);
    return { value: parseJsonText(source, "safe-integers") };
  } catch (error) {
    return {
      problems: [
        error instanceof Error ? `JSON parser reported: ${error.message}` : "Invalid JSON control."
      ]
    };
  }
}
function parseJsonText(source, numbers) {
  if (!source.isWellFormed())
    throw new Error("JSON contains an unpaired Unicode surrogate.");
  new JsonLexicalCheck(source, numbers).check();
  return JSON.parse(source);
}
var JsonLexicalCheck = class {
  constructor(source, numbers) {
    this.source = source;
    this.numbers = numbers;
  }
  source;
  numbers;
  offset = 0;
  check() {
    this.value(0);
    this.space();
    if (this.offset !== this.source.length)
      this.fail("Unexpected trailing input");
  }
  value(depth) {
    if (depth > 128) this.fail("JSON nesting exceeds 128");
    this.space();
    const character = this.source[this.offset];
    if (character === '"') {
      this.string();
      return;
    }
    if (character === "{") {
      this.offset++;
      this.space();
      if (this.take("}")) return;
      const keys = /* @__PURE__ */ new Set();
      while (this.offset < this.source.length) {
        this.space();
        const key = this.string();
        if (keys.has(key))
          this.fail(`Duplicate object key ${JSON.stringify(key)}`);
        keys.add(key);
        this.space();
        this.require(":");
        this.value(depth + 1);
        this.space();
        if (this.take("}")) return;
        this.require(",");
      }
      this.fail("Unterminated JSON container");
    }
    if (character === "[") {
      this.offset++;
      this.space();
      if (this.take("]")) return;
      while (this.offset < this.source.length) {
        this.value(depth + 1);
        this.space();
        if (this.take("]")) return;
        this.require(",");
      }
      this.fail("Unterminated JSON container");
    }
    for (const literal of ["true", "false", "null"]) {
      if (this.source.startsWith(literal, this.offset)) {
        this.offset += literal.length;
        return;
      }
    }
    const token = this.source.slice(this.offset).match(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/u)?.[0];
    if (token === void 0) this.fail("Expected a JSON value");
    const number = Number(token);
    if (this.numbers === "safe-integers") {
      if (!/^-?(?:0|[1-9][0-9]*)$/u.test(token) || !Number.isSafeInteger(number) || Object.is(number, -0))
        this.fail(
          "Numbers must be safe integer literals, excluding negative zero"
        );
    } else if (!Number.isFinite(number) || Object.is(number, -0) || Number.isInteger(number) && !Number.isSafeInteger(number)) {
      this.fail(
        "JSON numbers must be finite, without unsafe integers or negative zero"
      );
    }
    this.offset += token.length;
  }
  string() {
    const start = this.offset;
    this.require('"');
    let escaped = false;
    while (this.offset < this.source.length) {
      const character = this.source[this.offset++];
      if (!escaped && character === '"') {
        const value = JSON.parse(
          this.source.slice(start, this.offset)
        );
        if (typeof value !== "string") this.fail("Expected a string");
        for (const scalar of value) {
          const code = scalar.codePointAt(0);
          if (code !== void 0 && code >= 55296 && code <= 57343)
            this.fail("Unpaired Unicode surrogate");
        }
        return value;
      }
      escaped = !escaped && character === "\\";
    }
    return this.fail("Unterminated JSON string");
  }
  space() {
    while (/[\t\n\r ]/u.test(this.source[this.offset] ?? "x")) this.offset++;
  }
  take(character) {
    if (this.source[this.offset] !== character) return false;
    this.offset++;
    return true;
  }
  require(character) {
    if (!this.take(character))
      this.fail(`Expected ${JSON.stringify(character)}`);
  }
  fail(message) {
    throw new Error(`${message} at character ${this.offset}.`);
  }
};

// src/cheatsheet/types.ts
var cheatsheetAuthorities = [
  "owner-constraint",
  "issued-current",
  "official-solution",
  "module-derived",
  "registered-textbook",
  "historical",
  "original-example"
];
var cheatsheetLayouts = ["dense", "open-book"];

// src/cheatsheet/manifest.ts
var sha256Pattern = /^[a-f0-9]{64}$/u;
var idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
var sourceIdPattern = /^[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*$/u;
function objectAt(value, path) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${path} must be a mapping.`);
  }
  return value;
}
function stringAt(value, path) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${path} must be a non-empty string.`);
  }
  return value;
}
function numberAt(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${path} must be a number.`);
  }
  return value;
}
function sha256At(value, path) {
  const digest2 = stringAt(value, path);
  if (!sha256Pattern.test(digest2)) {
    throw new Error(`${path} must be a lowercase SHA-256 digest.`);
  }
  return digest2;
}
function relativePathAt(value, path) {
  const candidate = stringAt(value, path);
  const segments = candidate.split("/");
  if (candidate.startsWith("/") || candidate.includes("\\") || segments.some(
    (segment) => segment === "" || segment === "." || segment === ".."
  )) {
    throw new Error(`${path} must be a normalized module-relative path.`);
  }
  return candidate;
}
function authoringAt(value) {
  const authoring = objectAt(value, "authoring");
  if (authoring.kind === "self-contained") {
    return {
      kind: "self-contained",
      path: relativePathAt(authoring.path, "authoring.path"),
      sha256: sha256At(authoring.sha256, "authoring.sha256"),
      ...authoring.construction === void 0 ? {} : {
        construction: parseCheatsheetConstruction(authoring.construction)
      }
    };
  }
  if (authoring.construction !== void 0)
    throw new Error(
      "Construction provenance requires self-contained authority."
    );
  if (authoring.kind !== "fragments") {
    throw new Error("authoring.kind must be self-contained or fragments.");
  }
  if (!Array.isArray(authoring.fragments) || authoring.fragments.length === 0) {
    throw new Error("authoring.fragments must name at least one fragment.");
  }
  const paths = /* @__PURE__ */ new Set();
  const fragments = authoring.fragments.map((value2, index) => {
    const fragment = objectAt(value2, `authoring.fragments[${index}]`);
    const path = relativePathAt(
      fragment.path,
      `authoring.fragments[${index}].path`
    );
    if (paths.has(path)) {
      throw new Error(`authoring.fragments repeats ${path}.`);
    }
    paths.add(path);
    return {
      path,
      sha256: sha256At(fragment.sha256, `authoring.fragments[${index}].sha256`)
    };
  });
  return { kind: "fragments", fragments };
}
function constraintsAt(value) {
  const constraints = objectAt(value, "constraints");
  if (constraints.paper !== "A4") {
    throw new Error("constraints.paper must be A4.");
  }
  const { color } = constraints;
  if (color !== "color" && color !== "monochrome") {
    throw new Error("constraints.color must be color or monochrome.");
  }
  const pages = objectAt(constraints.pages, "constraints.pages");
  const { exact, maximum, unlimited } = pages;
  const { mode } = constraints;
  if (mode !== void 0 && mode !== "dense" && mode !== "open-book")
    throw new Error("constraints.mode must be dense or open-book.");
  if ([exact, maximum, unlimited].filter((value2) => value2 !== void 0).length !== 1)
    throw new Error(
      "constraints.pages requires exactly one of exact, maximum or unlimited."
    );
  const pageLimit = (value2) => {
    const number = numberAt(value2, "constraints.pages limit");
    if (!Number.isInteger(number) || number < 1)
      throw new Error("constraints.pages limit must be a positive integer.");
    return number;
  };
  if (unlimited !== void 0 && (unlimited !== true || mode !== "open-book"))
    throw new Error(
      "constraints.pages.unlimited must be true and requires open-book mode."
    );
  const columns2 = numberAt(constraints.columns, "constraints.columns");
  if (!Number.isInteger(columns2) || columns2 < 1 || columns2 > 6) {
    throw new Error("constraints.columns must be an integer from 1 to 6.");
  }
  const bodyPt = objectAt(constraints.body_pt, "constraints.body_pt");
  const preferred = numberAt(bodyPt.preferred, "constraints.body_pt.preferred");
  const floor = numberAt(bodyPt.floor, "constraints.body_pt.floor");
  if (floor <= 0 || preferred < floor) {
    throw new Error(
      "preferred body size must be at or above its positive floor."
    );
  }
  if (mode !== void 0 && color !== "color")
    throw new Error("A declared cheatsheet mode requires color.");
  if (mode === "open-book" && (columns2 !== 2 || floor !== 8 || preferred !== 8))
    throw new Error(
      "Open-book mode requires two columns and native 8 pt type."
    );
  let layout;
  if (constraints.layout !== void 0) {
    const raw = objectAt(constraints.layout, "constraints.layout");
    const rawMargins = objectAt(
      raw.margins_mm,
      "constraints.layout.margins_mm"
    );
    const nonnegative = (value2, name) => {
      const number = numberAt(value2, name);
      if (number < 0) throw new Error(`${name} must be nonnegative.`);
      return number;
    };
    const marginsMm = {
      left: nonnegative(rawMargins.left, "constraints.layout.margins_mm.left"),
      right: nonnegative(
        rawMargins.right,
        "constraints.layout.margins_mm.right"
      ),
      top: nonnegative(rawMargins.top, "constraints.layout.margins_mm.top"),
      bottom: nonnegative(
        rawMargins.bottom,
        "constraints.layout.margins_mm.bottom"
      )
    };
    const headerBottomMm = nonnegative(
      raw.header_bottom_mm,
      "constraints.layout.header_bottom_mm"
    );
    const footerTopMm = nonnegative(
      raw.footer_top_mm,
      "constraints.layout.footer_top_mm"
    );
    if (marginsMm.left + marginsMm.right >= 210 || marginsMm.top + marginsMm.bottom >= 297 || headerBottomMm > marginsMm.top || 297 - marginsMm.bottom > footerTopMm || footerTopMm > 297 || headerBottomMm >= footerTopMm)
      throw new Error(
        "Declared A4 body margins overlap furniture bands or leave no body area."
      );
    layout = { marginsMm, headerBottomMm, footerTopMm };
  }
  return {
    paper: "A4",
    ...mode === void 0 ? {} : { mode },
    pages: unlimited === true ? { unlimited } : exact === void 0 ? { maximum: pageLimit(maximum) } : { exact: pageLimit(exact) },
    color,
    columns: columns2,
    bodyPt: { preferred, floor },
    ...layout === void 0 ? {} : { layout }
  };
}
function sourcesAt(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("sources must contain at least one source.");
  }
  const ids = /* @__PURE__ */ new Set();
  return value.map((entry, index) => {
    const source = objectAt(entry, `sources[${index}]`);
    const id = stringAt(source.id, `sources[${index}].id`);
    if (!sourceIdPattern.test(id) || ids.has(id)) {
      throw new Error(`sources[${index}].id must be unique and stable.`);
    }
    ids.add(id);
    if (typeof source.authority !== "string" || !cheatsheetAuthorities.includes(
      source.authority
    )) {
      throw new Error(`sources[${index}].authority is unknown.`);
    }
    if (!Array.isArray(source.locators) || source.locators.length === 0) {
      throw new Error(`sources[${index}].locators must not be empty.`);
    }
    const locators = source.locators.map(
      (locator, locatorIndex) => stringAt(locator, `sources[${index}].locators[${locatorIndex}]`)
    );
    if (new Set(locators).size !== locators.length)
      throw new Error(`sources[${index}].locators must be unique.`);
    let requiredLocators;
    if (source.required_locators !== void 0) {
      if (!Array.isArray(source.required_locators) || source.required_locators.length === 0)
        throw new Error(
          `sources[${index}].required_locators must enumerate source items and subparts.`
        );
      requiredLocators = source.required_locators.map(
        (locator, locatorIndex) => stringAt(
          locator,
          `sources[${index}].required_locators[${locatorIndex}]`
        )
      );
      if (new Set(requiredLocators).size !== requiredLocators.length || requiredLocators.some((locator) => !locators.includes(locator)))
        throw new Error(
          `sources[${index}].required_locators must be unique members of locators.`
        );
    }
    return {
      id,
      path: relativePathAt(source.path, `sources[${index}].path`),
      sha256: sha256At(source.sha256, `sources[${index}].sha256`),
      authority: source.authority,
      locators,
      ...requiredLocators === void 0 ? {} : { requiredLocators }
    };
  });
}
function reviewAt(value) {
  const review = objectAt(value, "release.review");
  if (review.status !== "unreviewed" && review.status !== "pending" && review.status !== "passed") {
    throw new Error("release.review.status is unknown.");
  }
  if (review.status === "passed") {
    return {
      status: "passed",
      reviewedPdfSha256: sha256At(
        review.reviewed_pdf_sha256,
        "release.review.reviewed_pdf_sha256"
      )
    };
  }
  if (review.reviewed_pdf_sha256 !== void 0) {
    throw new Error("Only a passed review carries a reviewed PDF digest.");
  }
  return { status: review.status };
}
function parseCheatsheetManifest(source) {
  if (Buffer.byteLength(source) > 8 * 1024 * 1024)
    throw new Error("Manifest exceeds 8 MiB.");
  const root = objectAt(parseJsonText(source, "finite"), "manifest");
  if (root.schema_version !== 1) {
    throw new Error("schema_version must be 1.");
  }
  const artifact = objectAt(root.artifact, "artifact");
  const id = stringAt(artifact.id, "artifact.id");
  if (!idPattern.test(id)) {
    throw new Error("artifact.id must be a lowercase hyphenated identifier.");
  }
  const release = objectAt(root.release, "release");
  const releaseTex = relativePathAt(
    artifact.release_tex,
    "artifact.release_tex"
  );
  const releasePdf = relativePathAt(
    artifact.release_pdf,
    "artifact.release_pdf"
  );
  const support = relativePathAt(artifact.support, "artifact.support");
  const personalNotes = "10 Learning Materials/30 Personal Notes/";
  if (!releaseTex.startsWith(personalNotes) || !releasePdf.startsWith(personalNotes) || releaseTex.slice(personalNotes.length).includes("/") || releasePdf.slice(personalNotes.length).includes("/") || !releaseTex.endsWith(".tex") || !releasePdf.endsWith(".pdf") || releaseTex.slice(0, -4) !== releasePdf.slice(0, -4)) {
    throw new Error(
      "The release TeX/PDF must be one matching pair at Personal Notes top level."
    );
  }
  const expectedSupport = `${personalNotes}support/${id}`;
  if (support !== expectedSupport) {
    throw new Error(`artifact.support must be ${expectedSupport}.`);
  }
  const authoring = authoringAt(root.authoring);
  if (authoring.kind === "self-contained" && authoring.path !== releaseTex || authoring.kind === "fragments" && authoring.fragments.some(
    ({ path }) => !path.startsWith(`${support}/content/`)
  )) {
    throw new Error(
      "Authoring authority is either the release TeX or named fragments under support content."
    );
  }
  const coverage = relativePathAt(root.coverage, "coverage");
  if (coverage !== `${support}/coverage.csv`) {
    throw new Error(`coverage must be ${support}/coverage.csv.`);
  }
  const pdfSha256 = release.pdf_sha256 === void 0 ? void 0 : sha256At(release.pdf_sha256, "release.pdf_sha256");
  const review = reviewAt(release.review);
  if (review.status === "passed" && review.reviewedPdfSha256 !== pdfSha256) {
    throw new Error(
      "The passed review must name the exact released PDF digest."
    );
  }
  return {
    schemaVersion: 1,
    artifact: {
      id,
      title: stringAt(artifact.title, "artifact.title"),
      scope: stringAt(artifact.scope, "artifact.scope"),
      releaseTex,
      releasePdf,
      support
    },
    authoring,
    constraints: constraintsAt(root.constraints),
    sources: sourcesAt(root.sources),
    coverage,
    release: {
      ...release.tex_sha256 === void 0 ? {} : { texSha256: sha256At(release.tex_sha256, "release.tex_sha256") },
      ...pdfSha256 === void 0 ? {} : { pdfSha256 },
      review
    }
  };
}

// src/cheatsheet/manifest-json.ts
async function readCheatsheetManifestDocument(input) {
  const { moduleRoot, manifestPath } = input;
  if (!manifestPath.endsWith("/manifest.json"))
    throw new Error("Use the exact support manifest.json path.");
  const read = await readCheatsheetModuleText(moduleRoot, manifestPath);
  const manifest = parseCheatsheetManifest(read.text);
  if (manifestPath !== `${manifest.artifact.support}/manifest.json`)
    throw new Error("Use the exact artifact support manifest.json path.");
  const file2 = await resolveModuleFile(moduleRoot, manifestPath);
  const names = (await readdir(dirname(file2))).filter(
    (name) => /^manifest\.(?:json|ya?ml)$/iu.test(name)
  );
  if (names.length !== 1 || names[0] !== "manifest.json")
    throw new Error(
      "Competing or incorrectly named manifest. Keep only manifest.json in the artifact support folder."
    );
  return { ...read, manifest };
}

// src/cheatsheet/evidence.ts
async function loadCheatsheetEvidence(input) {
  const manifestRead = await readCheatsheetManifestDocument({
    moduleRoot: input.moduleRoot,
    manifestPath: input.manifestPath
  });
  const manifest = manifestRead.manifest;
  const coverageRead = await readCheatsheetModuleText(
    input.moduleRoot,
    manifest.coverage
  );
  const coverageText = coverageRead.text;
  const coverage = parseCheatsheetCoverage({
    csv: coverageText.replace(/^\uFEFF/u, ""),
    sourceIds: new Set(manifest.sources.map(({ id }) => id))
  });
  for (const source of manifest.sources) {
    const bytes = await readFile3(
      await resolveModuleFile(input.moduleRoot, source.path)
    );
    if (sha256Bytes(bytes) !== source.sha256) {
      throw new Error(`${source.path} no longer matches its declared SHA-256.`);
    }
  }
  const built = await buildCheatsheetReleaseSource({
    moduleRoot: input.moduleRoot,
    authoring: manifest.authoring
  });
  const releaseRead = await readCheatsheetModuleText(
    input.moduleRoot,
    manifest.artifact.releaseTex
  );
  const releaseSource = releaseRead.text;
  if (!Buffer.from(releaseRead.bytes).equals(built.bytes)) {
    throw new Error(
      "Release TeX is stale against its declared authoring authority."
    );
  }
  const template = assertCanonicalCheatsheetTemplate({
    source: releaseSource,
    constraints: manifest.constraints,
    required: input.requireCanonicalTemplate ?? false
  });
  validateCoverageCorrespondence(manifest, coverage, releaseSource);
  if (manifest.release.texSha256 !== built.sha256) {
    throw new Error("Release TeX digest does not describe the current source.");
  }
  const releasedPdf = await readFile3(
    await resolveModuleFile(input.moduleRoot, manifest.artifact.releasePdf)
  );
  if (manifest.release.pdfSha256 !== sha256Bytes(releasedPdf)) {
    throw new Error("Release PDF digest does not describe the current PDF.");
  }
  return {
    manifest,
    template,
    coverage,
    manifestBytes: manifestRead.bytes,
    manifestSha256: manifestRead.sha256,
    coverageSha256: coverageRead.sha256,
    coverageBytes: coverageRead.bytes,
    releaseBytes: releaseRead.bytes,
    releaseSource,
    releasedPdf
  };
}
function validateCoverageCorrespondence(manifest, coverage, source) {
  const labels = new Set(
    [
      ...source.replace(/(?<!\\)%[^\n]*/gu, "").matchAll(/\\label\s*\{([^{}]+)\}/gu)
    ].map((match) => match[1])
  );
  for (const source2 of manifest.sources) {
    if (!("requiredLocators" in source2) || source2.requiredLocators === void 0)
      continue;
    const required = source2.requiredLocators;
    if (!Array.isArray(required) || !required.every(
      (locator) => typeof locator === "string"
    ))
      throw new Error(
        "Required source inventory must contain locator strings."
      );
    for (const locator of required) {
      if (!coverage.some(
        (item) => item.sourceId === source2.id && item.locator === locator && item.priority === "required" && ["verbatim", "condensed", "cross-reference"].includes(
          item.disposition
        )
      )) {
        throw new Error(
          `Required source ${source2.id} locator ${locator} is absent from included required coverage.`
        );
      }
    }
  }
  for (const item of coverage) {
    const declared = manifest.sources.find(({ id }) => id === item.sourceId);
    if (!declared?.locators.includes(item.locator)) {
      throw new Error(
        `Coverage item ${item.id} locator is absent from its declared source locators.`
      );
    }
    if (item.artifactLocator !== void 0 && !labels.has(item.artifactLocator)) {
      throw new Error(
        `Coverage item ${item.id} names missing artifact label ${item.artifactLocator}.`
      );
    }
  }
}
function assertCheatsheetReleaseReady(evidence) {
  const pending = evidence.coverage.filter(
    (item) => item.priority === "required" && item.disposition === "pending"
  );
  if (evidence.coverage.length === 0 || pending.length > 0) {
    throw new Error(
      "Release requires nonempty coverage with every required item included."
    );
  }
}

// src/cheatsheet/locate.ts
import { execFile } from "node:child_process";
import { mkdir, readFile as readFile4, realpath as realpath2, writeFile } from "node:fs/promises";
import { basename, dirname as dirname2, isAbsolute as isAbsolute2, join as join3, relative as relative2, sep as sep2 } from "node:path";
import { promisify } from "node:util";

// src/cheatsheet/toolchain.ts
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join as join2 } from "node:path";
var cheatsheetExecutables = [
  "latexmk",
  "kpsewhich",
  "pdfinfo",
  "pdffonts",
  "pdftotext",
  "pdftoppm",
  "pdftohtml"
];
function cheatsheetExecutablePath(env = process.env) {
  if (env.ACADEMIC_OS_TOOL_PATH !== void 0) return env.ACADEMIC_OS_TOOL_PATH;
  const dependencies = join2(
    homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies"
  );
  return [
    ...new Set(
      [
        ...(env.PATH ?? "").split(delimiter),
        ...process.platform === "darwin" ? ["/Library/TeX/texbin", "/opt/homebrew/bin", "/usr/local/bin"] : [],
        join2(dependencies, "bin/override"),
        join2(dependencies, "bin/fallback"),
        join2(dependencies, "native/poppler/poppler/bin"),
        join2(homedir(), "Library/TinyTeX/bin/universal-darwin"),
        join2(homedir(), ".TinyTeX/bin/universal-darwin")
      ].filter(Boolean)
    )
  ].join(delimiter);
}
function findCheatsheetExecutable(executable, env = process.env) {
  for (const directory of cheatsheetExecutablePath(env).split(delimiter).filter(Boolean)) {
    const path = join2(directory, executable);
    try {
      accessSync(path, constants.X_OK);
      return path;
    } catch {
    }
  }
  return void 0;
}
function requireCheatsheetExecutable(executable) {
  const path = findCheatsheetExecutable(executable);
  if (path === void 0)
    throw new Error(
      `Missing cheatsheet executable: ${executable}. Set PATH or ACADEMIC_OS_TOOL_PATH to the complete TeX/Poppler toolchain.`
    );
  return path;
}

// src/cheatsheet/locate.ts
var run = promisify(execFile);
var ptsPerMm = 72 / 25.4;
var cropDpi = 300;
var overviewMaxEdgePx = 720;
var matchLimit = 20;
var geometryEpsilon = 5e-3;
async function inspectPdf(tool, args, pdf) {
  const task = run(requireCheatsheetExecutable(tool), args, {
    encoding: "buffer",
    env: { ...process.env, PATH: cheatsheetExecutablePath() },
    maxBuffer: 32 * 1024 * 1024,
    timeout: 15e3
  });
  task.child.stdin?.on("error", () => {
  });
  task.child.stdin?.end(pdf);
  try {
    return (await task).stdout;
  } catch (cause) {
    throw new Error(`${tool} could not inspect the verified PDF.`, { cause });
  }
}
function dimension(attributes, name) {
  return Number(
    new RegExp(`\\b${name}="(-?[0-9.]+)"`, "u").exec(attributes)?.[1]
  );
}
function decodeWord(text2) {
  return text2.replace(
    /&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|apos|quot);/giu,
    (entity, name) => {
      if (!name.startsWith("#"))
        return { amp: "&", lt: "<", gt: ">", apos: "'", quot: '"' }[name] ?? entity;
      const code = name.startsWith("#x") ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code <= 1114111 ? String.fromCodePoint(code) : entity;
    }
  );
}
function bodyColumns(width, constraints) {
  const layout = constraints?.layout;
  if (constraints === void 0 || layout === void 0) return [];
  const left = layout.marginsMm.left * ptsPerMm;
  const stride = (width - left - layout.marginsMm.right * ptsPerMm) / constraints.columns;
  if (stride <= 0) return [];
  return Array.from({ length: constraints.columns }, (_, index) => [
    left + index * stride,
    layout.headerBottomMm * ptsPerMm,
    left + (index + 1) * stride,
    layout.footerTopMm * ptsPerMm
  ]);
}
function enclosingBox(boxes) {
  const result = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [left, top, right, bottom] of boxes) {
    result[0] = Math.min(result[0], left);
    result[1] = Math.min(result[1], top);
    result[2] = Math.max(result[2], right);
    result[3] = Math.max(result[3], bottom);
  }
  return result;
}
function inferColumns(width, height, lines) {
  const scale = Math.min(2, 2048 / width);
  const bins = Math.ceil(width * scale);
  const ink = new Int32Array(bins + 1);
  const starts = new Uint32Array(bins);
  const top = height * 0.02;
  const bottom = height * 0.98;
  for (const words of lines) {
    for (const {
      box: [left, y, right, end]
    } of words) {
      if (y < top || end > bottom || left < 0 || right > width) continue;
      const start = Math.floor(left * scale);
      const finish = Math.ceil(right * scale);
      if (start >= finish) continue;
      starts[start] = (starts[start] ?? 0) + 1;
      ink[start] = (ink[start] ?? 0) + 1;
      ink[finish] = (ink[finish] ?? 0) - 1;
    }
  }
  for (let i = 1; i < bins; i += 1) ink[i] = (ink[i] ?? 0) + (ink[i - 1] ?? 0);
  const minimumGutterEvidence = Math.max(3, Math.ceil(lines.length * 0.02));
  const shoulder = Math.ceil(6 * scale);
  const reach = Math.ceil(3 * scale);
  const tolerance = Math.ceil(0.04 * bins);
  for (const count of [4, 3, 2]) {
    const cuts = [0];
    for (let column = 1; column < count; column += 1) {
      const expected = Math.round(bins * column / count);
      let edge;
      let evidence = minimumGutterEvidence - 1;
      for (let i = expected - tolerance; i <= expected + tolerance; i += 1) {
        const startsHere = starts[i] ?? 0;
        if (startsHere <= evidence) continue;
        for (let cut = i - 1; cut >= i - reach; cut -= 1) {
          if (ink[cut] === 0 && (ink[cut - shoulder] ?? 0) >= minimumGutterEvidence && (ink[cut + shoulder] ?? 0) >= minimumGutterEvidence) {
            let start = cut;
            let end = cut + 1;
            while (ink[start - 1] === 0) start -= 1;
            while (ink[end] === 0) end += 1;
            edge = (start + end) / (2 * scale);
            evidence = startsHere;
            break;
          }
        }
      }
      if (edge === void 0) break;
      cuts.push(edge);
    }
    if (cuts.length === count) {
      return cuts.map(
        (left, index) => [left, top, cuts[index + 1] ?? width, bottom]
      );
    }
  }
  return [];
}
function readPage(attributes, body, rotation, constraints) {
  const sideways = rotation % 180 !== 0;
  const width = dimension(attributes, sideways ? "height" : "width");
  const height = dimension(attributes, sideways ? "width" : "height");
  if (!(width > 0 && height > 0))
    throw new Error("PDF lookup lacked page geometry.");
  const raw = [];
  for (const [, contents = ""] of body.matchAll(
    /<block\b[^>]*>([\s\S]*?)<\/block>/gu
  )) {
    for (const [, line = ""] of contents.matchAll(
      /<line\b[^>]*>([\s\S]*?)<\/line>/gu
    )) {
      const words = [];
      for (const [, bounds = "", encoded = ""] of line.matchAll(
        /<word\b([^>]*)>([\s\S]*?)<\/word>/gu
      )) {
        const box = [
          dimension(bounds, "xMin"),
          dimension(bounds, "yMin"),
          dimension(bounds, "xMax"),
          dimension(bounds, "yMax")
        ];
        if (!box.every(Number.isFinite))
          throw new Error("PDF lookup lacked word geometry.");
        words.push({ text: decodeWord(encoded).normalize("NFC"), box });
      }
      if (words.length > 0) raw.push(words);
    }
  }
  const columns2 = constraints?.layout ? bodyColumns(width, constraints) : inferColumns(width, height, raw);
  const lines = [];
  for (const original of raw) {
    let words = [];
    let column = null;
    let left = 0;
    const addLine = (right) => {
      lines.push({
        words,
        text: words.map((word) => word.text).join(" "),
        box: enclosingBox(words.map((word) => word.box)),
        column,
        passageLeft: left,
        passageRight: right
      });
    };
    for (const word of original) {
      const { box } = word;
      const index = columns2.findIndex(
        (boundary) => box[0] >= boundary[0] - geometryEpsilon && box[1] >= boundary[1] - geometryEpsilon && box[2] <= boundary[2] + geometryEpsilon && box[3] <= boundary[3] + geometryEpsilon
      );
      const nextColumn = index < 0 ? null : index + 1;
      const previous = words.at(-1)?.box;
      if (previous) {
        const gap = box[0] - previous[2];
        const glyphHeight = Math.min(
          previous[3] - previous[1],
          box[3] - box[1]
        );
        if (nextColumn !== column || column === null && gap > 0.9 * glyphHeight) {
          const divider = (previous[2] + box[0]) / 2;
          addLine(divider);
          words = [];
          left = divider;
        }
      }
      column = nextColumn;
      words.push(word);
    }
    addLine(width);
  }
  return { width, height, columns: columns2, lines };
}
function passage(page, anchor) {
  const column = anchor.column === null ? void 0 : page.columns[anchor.column - 1];
  const candidates = page.lines.filter(
    (line) => line.column === anchor.column && (column !== void 0 || line.box[0] >= anchor.passageLeft && line.box[2] <= anchor.passageRight && line.box[0] < anchor.box[2] && line.box[2] > anchor.box[0])
  ).sort((a, b) => a.box[1] - b.box[1]);
  const index = candidates.indexOf(anchor);
  let start = index;
  let end = index + 1;
  let leftLimit = anchor.passageLeft;
  let rightLimit = anchor.passageRight;
  let content = anchor.box;
  for (const [direction, limit] of [
    [-1, 1],
    [1, column === void 0 ? 5 : 10]
  ]) {
    let previous = anchor;
    let rows = 0;
    for (let step = 1; ; step += 1) {
      const line = candidates[index + direction * step];
      if (line === void 0) break;
      const [before, after] = direction < 0 ? [line, previous] : [previous, line];
      const gap = after.box[1] - before.box[3];
      const height = Math.max(
        before.box[3] - before.box[1],
        after.box[3] - after.box[1]
      );
      const gapLimit = column === void 0 ? Math.min(18, height * 2) : Math.min(12, height * 1.25);
      if (gap > gapLimit) break;
      if (column === void 0 || gap >= -0.3 * height) rows += 1;
      if (rows > limit) break;
      const combined = enclosingBox([content, line.box]);
      const left2 = Math.max(line.passageLeft, leftLimit);
      const right2 = Math.min(line.passageRight, rightLimit);
      if (column === void 0 && (combined[0] < left2 || combined[2] > right2))
        break;
      content = combined;
      leftLimit = left2;
      rightLimit = right2;
      if (direction < 0) start -= 1;
      else end += 1;
      previous = line;
    }
  }
  const context = candidates.slice(start, end);
  const [left, top, right, bottom] = content;
  const above = candidates[start - 1]?.box[3] ?? 0;
  const below = candidates[end]?.box[1] ?? page.height;
  return {
    nearby: context.map((line) => line.text).join("\n"),
    crop: {
      width: page.width,
      height: page.height,
      box: [
        column?.[0] ?? Math.max(left - 2, leftLimit),
        Math.max(column?.[1] ?? 0, top - 2, Math.min(top, above)),
        column !== void 0 && anchor.column === page.columns.length ? Math.min(page.width, right + 2) : column?.[2] ?? Math.min(right + 2, rightLimit),
        Math.min(
          column?.[3] ?? page.height,
          bottom + 2,
          Math.max(bottom, below)
        )
      ]
    }
  };
}
function findMatches(xml, rotations, query, constraints) {
  const literal = query.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const expression = new RegExp(
    `(?<![\\p{L}\\p{N}\\p{M}])${literal}(?![\\p{L}\\p{N}\\p{M}])`,
    "giu"
  );
  const matches = [];
  let page = 0;
  let hasText = false;
  let matchCount = 0;
  let anchor;
  for (const [, attributes = "", body = ""] of xml.matchAll(
    /<page\b([^>]*)>([\s\S]*?)<\/page>/gu
  )) {
    page += 1;
    const rotation = rotations.get(page);
    if (rotation === void 0 || rotation % 90 !== 0)
      throw new Error("PDF lookup lacked page orientation.");
    const pageConstraints = rotation === 0 ? constraints : void 0;
    const geometry = readPage(attributes, body, rotation, pageConstraints);
    hasText ||= geometry.lines.length > 0;
    for (const line of geometry.lines) {
      for (const { 0: text2, index } of line.text.matchAll(expression)) {
        matchCount += 1;
        if (matches.length === matchLimit) continue;
        let offset = 0;
        const hit = [];
        for (const word of line.words) {
          if (offset < index + text2.length && offset + word.text.length > index)
            hit.push(word.box);
          offset += word.text.length + 1;
        }
        if (matchCount === 1) anchor = { geometry, line };
        matches.push({
          page,
          column: pageConstraints?.layout === void 0 ? null : line.column,
          text: text2,
          nearby: line.text.slice(
            Math.max(0, index - 80),
            index + text2.length + 80
          ),
          boxPt: enclosingBox(hit)
        });
      }
    }
  }
  if (page === 0)
    throw new Error("PDF lookup lacked extractable page geometry.");
  const [first] = matches;
  const context = matchCount === 1 && first && anchor ? passage(anchor.geometry, anchor.line) : void 0;
  if (first && context) first.nearby = context.nearby;
  return { matches, matchCount, crop: context?.crop, hasText };
}
async function renderPagePng(pdf, page, options) {
  const png = await inspectPdf(
    "pdftoppm",
    [
      "-f",
      String(page),
      "-l",
      String(page),
      ...options,
      "-png",
      "-singlefile",
      "-"
    ],
    pdf
  );
  if (png.length < 24 || png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
    throw new Error("Poppler returned no PNG render.");
  return png;
}
async function writeCrop(destination, moduleRoot, pdf, page, geometry, overviewMatch) {
  const directory = join3(
    await realpath2(dirname2(destination)),
    basename(destination)
  );
  const moduleRelative = relative2(await realpath2(moduleRoot), directory);
  if (moduleRelative !== ".." && !moduleRelative.startsWith(`..${sep2}`) && !isAbsolute2(moduleRelative))
    throw new Error("Use a new crop directory outside the Module.");
  const scale = cropDpi / 72;
  const [left, top, right, bottom] = geometry.box;
  const x = Math.max(0, Math.ceil(left * scale));
  const y = Math.max(0, Math.floor(top * scale));
  const w = Math.min(Math.ceil(geometry.width * scale), Math.floor(right * scale)) - x;
  const h = Math.min(Math.ceil(geometry.height * scale), Math.ceil(bottom * scale)) - y;
  if (w <= 0 || h <= 0) throw new Error("PDF lookup crop is outside the page.");
  const [png, overview] = await Promise.all([
    renderPagePng(pdf, page, [
      "-r",
      String(cropDpi),
      "-x",
      String(x),
      "-y",
      String(y),
      "-W",
      String(w),
      "-H",
      String(h)
    ]),
    overviewMatch === void 0 ? void 0 : renderPagePng(pdf, page, ["-scale-to", String(overviewMaxEdgePx)])
  ]);
  await mkdir(directory, { mode: 448 });
  const path = join3(directory, "match.png");
  await writeFile(path, png, { flag: "wx", mode: 384 });
  const crop = {
    path,
    sha256: sha256Bytes(png),
    dpi: cropDpi,
    boundsPx: { x, y, w, h }
  };
  if (overview === void 0 || overviewMatch === void 0) return { crop };
  const overviewPath = join3(directory, "page-overview.png");
  await writeFile(overviewPath, overview, { flag: "wx", mode: 384 });
  const widthPx = overview.readUInt32BE(16);
  const heightPx = overview.readUInt32BE(20);
  const [leftPt, topPt, rightPt, bottomPt] = overviewMatch;
  const scaleX = widthPx / geometry.width;
  const scaleY = heightPx / geometry.height;
  const matchBoxPx = [
    Math.floor(leftPt * scaleX),
    Math.floor(topPt * scaleY),
    Math.ceil(rightPt * scaleX),
    Math.ceil(bottomPt * scaleY)
  ];
  return {
    crop,
    pageOverview: {
      path: overviewPath,
      sha256: sha256Bytes(overview),
      page,
      widthPx,
      heightPx,
      matchBoxPx
    }
  };
}
async function locateCheatsheet(input) {
  const {
    moduleRoot,
    manifestPath,
    pdfPath,
    pdfSha256,
    cropDirectory,
    cropContext
  } = input;
  const query = input.query.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (!isAbsolute2(moduleRoot) || !query || query.length > 200)
    throw new Error(
      "Use an absolute Module root and a query of 1\u2013200 characters."
    );
  if (cropContext === "page" && cropDirectory === void 0)
    throw new Error("--crop-context page requires --crop-directory.");
  if (cropDirectory !== void 0 && !isAbsolute2(cropDirectory))
    throw new Error("Use an absolute external scratch crop directory.");
  if (manifestPath !== void 0 ? pdfPath !== void 0 || pdfSha256 !== void 0 : pdfPath === void 0 || pdfSha256 === void 0)
    throw new Error("Supply --manifest or both --pdf and --pdf-sha256.");
  const document = manifestPath === void 0 ? void 0 : await readCheatsheetManifestDocument({ moduleRoot, manifestPath });
  const path = document?.manifest.artifact.releasePdf ?? pdfPath;
  const expected = document?.manifest.release.pdfSha256 ?? pdfSha256;
  if (path === void 0 || isAbsolute2(path) || !path.toLowerCase().endsWith(".pdf") || expected === void 0 || !/^[0-9a-f]{64}$/u.test(expected))
    throw new Error(
      "Use a Module-relative PDF path with an expected lowercase SHA-256."
    );
  const pdf = await readFile4(await resolveModuleFile(moduleRoot, path));
  if (sha256Bytes(pdf) !== expected)
    throw new Error("PDF bytes do not match the expected SHA-256.");
  const [xml, info] = await Promise.all([
    inspectPdf("pdftotext", ["-enc", "UTF-8", "-bbox-layout", "-", "-"], pdf),
    inspectPdf("pdfinfo", ["-f", "1", "-l", "2147483647", "-"], pdf)
  ]);
  const rotations = /* @__PURE__ */ new Map();
  for (const [, page, degrees] of info.toString("utf8").matchAll(/^Page\s+(\d+) rot:\s+(-?\d+)$/gmu))
    rotations.set(Number(page), Number(degrees));
  const { matches, matchCount, crop, hasText } = findMatches(
    xml.toString("utf8"),
    rotations,
    query,
    document?.manifest.constraints
  );
  const [first] = matches;
  return {
    schemaVersion: 1,
    status: matchCount > 1 ? "ambiguous" : matchCount === 1 ? "matched" : !hasText ? "no-extracted-text" : "no-text-match",
    pdf: { path, sha256: expected },
    ...document === void 0 ? {} : { manifestSha256: document.sha256 },
    query,
    scope: "Extracted text can join columns or omit equations. Inspect the rendered passage for column boundaries, conditions and method.",
    columnBasis: matches.every(({ column }) => column === null) ? null : "declared-equal-width-body",
    matchCount,
    matches,
    ...cropDirectory !== void 0 && matchCount === 1 && first !== void 0 && crop !== void 0 ? await writeCrop(
      cropDirectory,
      moduleRoot,
      pdf,
      first.page,
      crop,
      cropContext === "page" && document === void 0 ? first.boxPt : void 0
    ) : {}
  };
}

// src/cheatsheet/measurement-schema.ts
function isMapping(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function objectAt2(value, path) {
  if (!isMapping(value)) throw new Error(`${path} must be an object.`);
  return value;
}
function stringAt2(value, path) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${path} must be a nonempty string.`);
  }
  return value;
}
function numberAt2(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be a finite nonnegative number.`);
  }
  return value;
}
function positiveIntegerAt(value, path) {
  const number = numberAt2(value, path);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${path} must be a positive integer.`);
  }
  return number;
}
function sha256At2(value, path) {
  const digest2 = stringAt2(value, path);
  if (!/^[a-f0-9]{64}$/u.test(digest2)) {
    throw new Error(`${path} must be a lowercase SHA-256 digest.`);
  }
  return digest2;
}
function artifactAt(value, path) {
  const object = objectAt2(value, path);
  const candidate = stringAt2(object.path, `${path}.path`);
  if (candidate.startsWith("/") || candidate.includes("\\") || candidate.split("/").some((part) => ["", ".", ".."].includes(part))) {
    throw new Error(`${path}.path must be a normalized module-relative path.`);
  }
  return {
    path: candidate,
    sha256: sha256At2(object.sha256, `${path}.sha256`)
  };
}
function artifactsAt(value, path) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${path} must contain retained evidence.`);
  }
  return value.map(
    (entry, index) => artifactAt(entry, `${path}[${index}]`)
  );
}
function rendersAt(value, path) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${path} must contain one render per page.`);
  }
  return value.map((entry, index) => ({
    ...artifactAt(entry, `${path}[${index}]`),
    page: positiveIntegerAt(
      objectAt2(entry, path).page,
      `${path}[${index}].page`
    )
  }));
}
function buildAt(value) {
  const build = objectAt2(value, "measurements.build");
  return {
    id: sha256At2(build.id, "measurements.build.id"),
    source: artifactAt(build.source, "measurements.build.source"),
    pdf: artifactAt(build.pdf, "measurements.build.pdf"),
    releasedPdf: artifactAt(
      build.releasedPdf,
      "measurements.build.releasedPdf"
    ),
    aux: artifactAt(build.aux, "measurements.build.aux"),
    log: artifactAt(build.log, "measurements.build.log"),
    pdfInfo: artifactAt(build.pdfInfo, "measurements.build.pdfInfo"),
    fontXml: artifactAt(build.fontXml, "measurements.build.fontXml"),
    fullXml: artifactAt(build.fullXml, "measurements.build.fullXml"),
    renders: rendersAt(build.renders, "measurements.build.renders"),
    releasedRenders: rendersAt(
      build.releasedRenders,
      "measurements.build.releasedRenders"
    )
  };
}
function observationAt(value, path, parseValue) {
  const object = objectAt2(value, path);
  if (object.kind === "unknown") {
    if ("value" in object || "method" in object || "evidence" in object) {
      throw new Error(
        `${path}: unknown observations cannot carry a value or claim evidence.`
      );
    }
    return {
      kind: "unknown",
      reason: stringAt2(object.reason, `${path}.reason`)
    };
  }
  if (object.kind !== "measured" && object.kind !== "manual") {
    throw new Error(`${path}.kind must be measured, manual or unknown.`);
  }
  return {
    kind: object.kind,
    value: parseValue(object.value, `${path}.value`),
    method: stringAt2(object.method, `${path}.method`),
    evidence: artifactsAt(object.evidence, `${path}.evidence`)
  };
}
function geometryAt(value, path) {
  const object = objectAt2(value, path);
  const geometry = {
    topMm: numberAt2(object.topMm, `${path}.topMm`),
    bottomMm: numberAt2(object.bottomMm, `${path}.bottomMm`),
    contentTopMm: numberAt2(object.contentTopMm, `${path}.contentTopMm`),
    contentBottomMm: numberAt2(
      object.contentBottomMm,
      `${path}.contentBottomMm`
    ),
    largestInternalGapBaselines: numberAt2(
      object.largestInternalGapBaselines,
      `${path}.largestInternalGapBaselines`
    )
  };
  if (geometry.bottomMm <= geometry.topMm || geometry.bottomMm > 297 || geometry.contentTopMm < geometry.topMm || geometry.contentBottomMm < geometry.contentTopMm || geometry.contentBottomMm > geometry.bottomMm) {
    throw new Error(
      `${path} must describe ordered content bounds within an A4 column.`
    );
  }
  return geometry;
}
function continuationAt(value, path) {
  const object = objectAt2(value, path);
  if (object.status === "none" || object.status === "unidentified") {
    return { status: object.status };
  }
  if (object.status === "identified") {
    return {
      status: "identified",
      label: stringAt2(object.label, `${path}.label`)
    };
  }
  throw new Error(`${path}.status must be none, identified or unidentified.`);
}
function parseCheatsheetMeasurementEvidence(value) {
  const root = objectAt2(value, "measurements");
  if (root.schemaVersion !== 2) {
    throw new Error(
      "measurements.schemaVersion must be 2; unsupported numeric-only measurements cannot establish release fitness."
    );
  }
  const release = objectAt2(root.release, "measurements.release");
  const metrics = objectAt2(root.metrics, "measurements.metrics");
  if (!Array.isArray(root.columns) || root.columns.length === 0) {
    throw new Error(
      "measurements.columns must describe every page and column."
    );
  }
  return {
    schemaVersion: 2,
    release: {
      artifactId: stringAt2(
        release.artifactId,
        "measurements.release.artifactId"
      ),
      manifestSha256: sha256At2(
        release.manifestSha256,
        "measurements.release.manifestSha256"
      ),
      texSha256: sha256At2(release.texSha256, "measurements.release.texSha256"),
      pdfSha256: sha256At2(release.pdfSha256, "measurements.release.pdfSha256")
    },
    build: buildAt(root.build),
    metrics: {
      pages: observationAt(
        metrics.pages,
        "measurements.metrics.pages",
        positiveIntegerAt
      ),
      bodyPt: observationAt(
        metrics.bodyPt,
        "measurements.metrics.bodyPt",
        numberAt2
      ),
      overfullBoxes: observationAt(
        metrics.overfullBoxes,
        "measurements.metrics.overfullBoxes",
        numberAt2
      ),
      missingGlyphs: observationAt(
        metrics.missingGlyphs,
        "measurements.metrics.missingGlyphs",
        numberAt2
      )
    },
    columns: root.columns.map((entry, index) => {
      const path = `measurements.columns[${index}]`;
      const column = objectAt2(entry, path);
      return {
        page: positiveIntegerAt(column.page, `${path}.page`),
        column: positiveIntegerAt(column.column, `${path}.column`),
        geometry: observationAt(
          column.geometry,
          `${path}.geometry`,
          geometryAt
        ),
        continuation: observationAt(
          column.continuation,
          `${path}.continuation`,
          continuationAt
        )
      };
    })
  };
}
var cheatsheetMeasurementSchema = {
  format: "JSON",
  schemaVersion: 2,
  release: ["artifactId", "manifestSha256", "texSha256", "pdfSha256"],
  build: {
    id: "SHA-256 of canonical build evidence digests; paths excluded",
    artifacts: [
      "source",
      "pdf",
      "releasedPdf",
      "aux",
      "log",
      "pdfInfo",
      "fontXml",
      "fullXml"
    ],
    renders: "renders and releasedRenders: [{page, path, sha256}], sequential page order"
  },
  observation: {
    known: "{kind: measured|manual, value, method, evidence: [{path, sha256}]}",
    unknown: "{kind: unknown, reason}; no value; blocks fitting"
  },
  metrics: ["pages", "bodyPt", "overfullBoxes", "missingGlyphs"],
  columns: {
    identity: ["page", "column"],
    geometryValue: [
      "topMm",
      "bottomMm",
      "contentTopMm",
      "contentBottomMm",
      "largestInternalGapBaselines"
    ],
    continuationValue: "{status: none|unidentified} or {status: identified, label}",
    evidence: "Geometry and continuation observations reference this page's retained released render; identified continuations also reference compiled AUX"
  },
  evidence: "Normalized module-relative paths beneath artifact.support; every file and SHA-256 checked. Numeric metrics corroborated by retained pdfinfo, font XML and log. Manual layout observations remain manual, not machine proof."
};

// src/cheatsheet/measurements.ts
import { readFile as readFile5 } from "node:fs/promises";

// src/cheatsheet/fit.ts
var priorityRank = {
  required: 0,
  high: 1,
  useful: 2,
  extension: 3
};
var denseDoubleSidedTailMm = 6;
function included(item) {
  return item.disposition !== "excluded" && item.disposition !== "pending";
}
function optionalCompression(item) {
  if (item.priority === "extension") return "remove";
  if (item.disposition === "verbatim") return "condense";
  if (item.disposition === "condensed") return "cross-reference";
  return void 0;
}
function planCheatsheetFit(input) {
  const requiredPending = input.coverage.filter(
    (item) => item.priority === "required" && !included(item)
  );
  const hardFailures = [
    ...requiredPending.length === 0 ? [] : [`${requiredPending.length} required coverage items are pending.`],
    ...input.measurements.bodyPt < input.constraints.bodyPt.floor ? ["Body text is below the declared font floor."] : [],
    ...input.measurements.overfullBoxes > 0 ? [`${input.measurements.overfullBoxes} overfull boxes remain.`] : [],
    ...input.measurements.missingGlyphs > 0 ? [`${input.measurements.missingGlyphs} missing glyphs remain.`] : [],
    ...input.measurements.unidentifiedContinuations > 0 ? [
      `${input.measurements.unidentifiedContinuations} column continuations are unidentified.`
    ] : []
  ];
  if (hardFailures.length > 0) {
    return { kind: "blocked", reasons: hardFailures };
  }
  const limit = input.constraints.pages.exact ?? input.constraints.pages.maximum;
  const overflow = limit !== void 0 && input.measurements.pages > limit;
  if (overflow) {
    if (input.constraints.mode === "open-book")
      return {
        kind: "user-choice",
        reason: "Complete open-book content exceeds the issued page limit at 8 pt."
      };
    const candidate = input.coverage.filter((item) => included(item) && item.priority !== "required").sort(
      (left, right) => priorityRank[right.priority] - priorityRank[left.priority]
    ).map((item) => ({ item, operation: optionalCompression(item) })).find(
      (candidate2) => candidate2.operation !== void 0
    );
    if (candidate !== void 0) {
      return {
        kind: "compress",
        itemId: candidate.item.id,
        operation: candidate.operation,
        reason: "The page limit is exceeded; change the lowest-priority included item first."
      };
    }
    const requiredCandidate = input.coverage.find(
      (item) => included(item) && item.priority === "required" && item.disposition === "verbatim"
    );
    if (requiredCandidate !== void 0) {
      return {
        kind: "compress",
        itemId: requiredCandidate.id,
        operation: "condense",
        reason: "The page limit is exceeded; shorten this required item while retaining its conditions and reasoning."
      };
    }
    if (input.measurements.bodyPt > input.constraints.bodyPt.floor) {
      const nextBodyPt = Math.max(
        input.constraints.bodyPt.floor,
        Math.round((input.measurements.bodyPt - 0.1) * 1e3) / 1e3
      );
      return {
        kind: "adjust-font",
        bodyPt: nextBodyPt,
        reason: "Content compression is exhausted; measure the next native body size before changing a hard constraint."
      };
    }
    return {
      kind: "user-choice",
      reason: `Required content still exceeds the page limit at the measured ${input.measurements.bodyPt}pt floor; page count or content scope must change.`
    };
  }
  const exactPages = input.constraints.pages.exact;
  const doubleSided = input.constraints.mode === "dense" && exactPages === 2;
  const edgeGap = input.denseFinals ? Math.max(
    input.measurements.initialColumnUnusedMm,
    input.measurements.finalColumnUnusedMm
  ) > denseColumnEdgeToleranceMm : input.measurements.finalColumnUnusedMm > (doubleSided ? denseDoubleSidedTailMm : 12);
  const underfilled = input.constraints.mode !== "open-book" && (edgeGap || input.measurements.internalVoidBaselines > 3);
  const sparse = exactPages !== void 0 && input.measurements.pages < exactPages || underfilled;
  if (sparse) {
    const candidate = input.coverage.filter((item) => item.disposition === "pending").sort(
      (left, right) => priorityRank[left.priority] - priorityRank[right.priority]
    ).at(0);
    if (candidate !== void 0) {
      return {
        kind: "expand",
        itemId: candidate.id,
        reason: "Use the highest-priority unused sourced item before adding original material."
      };
    }
    if (exactPages !== void 0 && input.measurements.pages < exactPages) {
      return {
        kind: "blocked",
        reasons: [
          `Release has ${input.measurements.pages} pages; exactly ${exactPages} are required and no sourced expansion remains.`
        ]
      };
    }
    if ((input.denseFinals || doubleSided) && underfilled) {
      return {
        kind: "blocked",
        reasons: [
          input.denseFinals ? `Locked dense columns allow at most ${denseColumnEdgeToleranceMm} mm unused at either edge and three empty baselines within the body.` : `Dense double-sided columns allow at most ${denseDoubleSidedTailMm} mm unused at the bottom and three empty baselines within the body.`
        ]
      };
    }
    return {
      kind: "accept",
      reason: "No sourced candidate remains; recorded whitespace does not license filler."
    };
  }
  return {
    kind: "accept",
    reason: "Coverage and supplied fit constraints pass."
  };
}

// src/cheatsheet/pdf-inspection.ts
var fontMeasurementZoom = 3;
var fontMeasurementTolerance = 0.2;
var ptPerMm = 72 / 25.4;
var denseBody = { side: 1.6, gutter: 0.65, top: 4.9, bottom: 4.6 };
var denseColumns = 4;
var denseInternalBandLimitMm = 4 * 3.75 / ptPerMm;
function assertDenseColumnFill(xml, pageCount) {
  const side = denseBody.side * ptPerMm;
  const gutter = denseBody.gutter * ptPerMm;
  const top = denseBody.top * ptPerMm;
  const bottomMargin = denseBody.bottom * ptPerMm;
  const tolerance = denseColumnEdgeToleranceMm * ptPerMm;
  const pages = [
    ...xml.matchAll(
      /<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/gu
    )
  ];
  if (pages.length === 0 || pages.length !== pageCount)
    throw new Error(
      "Dense column verification needs bounds for every PDF page."
    );
  for (const [index, [, width, height, words = ""]] of pages.entries()) {
    const bottom = Number(height) - bottomMargin;
    const stride = (Number(width) - 2 * side + gutter) / denseColumns;
    const columns2 = Array.from({ length: denseColumns }, () => ({
      first: Infinity,
      last: -Infinity
    }));
    for (const [, xMin, yMin, xMax, yMax] of words.matchAll(
      /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)"/gu
    )) {
      const x = (Number(xMin) + Number(xMax)) / 2;
      const y = (Number(yMin) + Number(yMax)) / 2;
      const column = columns2[Math.floor((x - side + gutter / 2) / stride)];
      if (column === void 0 || y < top || y > bottom) continue;
      column.first = Math.min(column.first, Number(yMin));
      column.last = Math.max(column.last, Number(yMax));
    }
    for (const [column, { first, last }] of columns2.entries()) {
      if (!Number.isFinite(first))
        throw new Error(
          `Dense page ${index + 1} column ${column + 1} has no body text.`
        );
      for (const [edge, distance] of [
        ["top", first - top],
        ["bottom", bottom - last]
      ]) {
        if (distance > tolerance)
          throw new Error(
            `Dense page ${index + 1} column ${column + 1} leaves a ${edge} gap (${(distance / ptPerMm).toFixed(1)} mm; at most ${denseColumnEdgeToleranceMm} mm).`
          );
      }
    }
  }
  return pages.length * denseColumns;
}
function assertDenseColumnInteriors(rgb, width, height, page) {
  const pxPerMm = width / 210;
  const rowsPerMm = height / 297;
  const stride = (210 - 2 * denseBody.side + denseBody.gutter) / denseColumns;
  const top = Math.ceil(denseBody.top * rowsPerMm);
  const bottom = Math.floor((297 - denseBody.bottom) * rowsPerMm);
  for (let column = 0; column < denseColumns; column++) {
    const start = denseBody.side + column * stride;
    const left = Math.ceil(start * pxPerMm);
    const right = Math.floor((start + stride - denseBody.gutter) * pxPerMm);
    let previousOccupied;
    for (let row = top; row < bottom; row++) {
      let darkest = 255;
      let lightest = 0;
      for (let x = left; x < right; x++) {
        const pixel = (row * width + x) * 3;
        const gray = ((rgb[pixel] ?? 255) * 3 + (rgb[pixel + 1] ?? 255) * 6 + (rgb[pixel + 2] ?? 255)) / 10;
        darkest = Math.min(darkest, gray);
        lightest = Math.max(lightest, gray);
        if (darkest <= 225 && lightest - darkest >= 24) break;
      }
      if (darkest > 225 || lightest - darkest < 24) continue;
      if (previousOccupied !== void 0) {
        const firstBlankRow = previousOccupied + 1;
        const gapMm = (row - firstBlankRow) / rowsPerMm;
        if (gapMm > denseInternalBandLimitMm)
          throw new Error(
            `Dense page ${page} column ${column + 1} has an unoccupied body band ${(firstBlankRow / rowsPerMm).toFixed(1)}\u2013${(row / rowsPerMm).toFixed(1)} mm from the page top (${gapMm.toFixed(1)} mm; at most ${denseInternalBandLimitMm.toFixed(1)} mm).`
          );
      }
      previousOccupied = row;
    }
  }
}
function attribute(attributes, name) {
  const value = Number(
    new RegExp(`\\b${name}="(-?[0-9.]+)"`, "u").exec(attributes)?.[1]
  );
  if (!Number.isFinite(value)) throw new Error(`PDF XML lacks finite ${name}.`);
  return value / fontMeasurementZoom;
}
function inspectPdfBoundaries(xml, layout) {
  let pages = 0;
  let textBoxes = 0;
  const mm = 72 / 25.4;
  const tolerance = 0.5;
  for (const match of xml.matchAll(/<page\b([^>]*)>([\s\S]*?)<\/page>/gu)) {
    pages += 1;
    const width = attribute(match[1] ?? "", "width");
    const height = attribute(match[1] ?? "", "height");
    for (const text2 of (match[2] ?? "").matchAll(
      /<text\b([^>]*)>([\s\S]*?)<\/text>/gu
    )) {
      if (visibleCharacterCount(text2[2] ?? "") === 0) continue;
      textBoxes += 1;
      const attributes = text2[1] ?? "";
      const left = attribute(attributes, "left");
      const top = attribute(attributes, "top");
      const right = left + attribute(attributes, "width");
      const bottom = top + attribute(attributes, "height");
      if (left < -tolerance || top < -tolerance || right > width + tolerance || bottom > height + tolerance)
        throw new Error(
          `Off-page PDF text on page ${pages}: ${[left, top, right, bottom].join(",")}.`
        );
      if (layout === void 0) continue;
      const headerBottom = layout.headerBottomMm * mm;
      const footerTop = layout.footerTopMm * mm;
      if (top < headerBottom - tolerance && bottom > headerBottom + tolerance || top < footerTop - tolerance && bottom > footerTop + tolerance)
        throw new Error(
          `PDF text crosses a header/footer clearance on page ${pages}.`
        );
      if (top >= headerBottom - tolerance && bottom <= footerTop + tolerance && (left < layout.marginsMm.left * mm - tolerance || right > width - layout.marginsMm.right * mm + tolerance || top < layout.marginsMm.top * mm - tolerance || bottom > height - layout.marginsMm.bottom * mm + tolerance))
        throw new Error(
          `PDF body text crosses its declared boundary on page ${pages}.`
        );
    }
  }
  if (pages === 0 || textBoxes === 0)
    throw new Error("PDF XML contains no inspectable pages/text.");
  return { pages, textBoxes, furnitureChecked: layout !== void 0 };
}
function visibleCharacterCount(xmlText) {
  return xmlText.replace(/<[^>]+>/gu, "").replace(/&(?:#x?[0-9A-Fa-f]+|[A-Za-z]+);/gu, "x").replace(/\s/gu, "").length;
}
function dominantBodyPointSize(xml) {
  const weights = /* @__PURE__ */ new Map();
  const pages = xml.matchAll(/<page\b[^>]*>([\s\S]*?)<\/page>/gu);
  for (const pageMatch of pages) {
    const page = pageMatch[1] ?? "";
    const sizes = /* @__PURE__ */ new Map();
    for (const font of page.matchAll(/<fontspec\b([^>]*)\/>/gu)) {
      const attributes = font[1] ?? "";
      const id = /\bid="([^"]+)"/u.exec(attributes)?.[1];
      const scaledSize = Number(/\bsize="([0-9.]+)"/u.exec(attributes)?.[1]);
      if (id !== void 0 && Number.isFinite(scaledSize)) {
        sizes.set(id, scaledSize / fontMeasurementZoom);
      }
    }
    for (const text2 of page.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gu)) {
      const id = /\bfont="([^"]+)"/u.exec(text2[1] ?? "")?.[1];
      const size = id === void 0 ? void 0 : sizes.get(id);
      const weight = visibleCharacterCount(text2[2] ?? "");
      if (size !== void 0 && weight > 0) {
        weights.set(size, (weights.get(size) ?? 0) + weight);
      }
    }
  }
  const bodySize = [...weights].sort(
    ([leftSize, leftWeight], [rightSize, rightWeight]) => rightWeight - leftWeight || leftSize - rightSize
  ).at(0)?.[0];
  if (bodySize === void 0) {
    throw new Error("PDF font inspection found no visible text.");
  }
  return bodySize;
}

// src/cheatsheet/measurements.ts
function cheatsheetBuildEvidenceId(build) {
  return sha256Bytes(
    Buffer.from(
      JSON.stringify({
        source: build.source.sha256,
        pdf: build.pdf.sha256,
        releasedPdf: build.releasedPdf.sha256,
        aux: build.aux.sha256,
        log: build.log.sha256,
        pdfInfo: build.pdfInfo.sha256,
        fontXml: build.fontXml.sha256,
        fullXml: build.fullXml.sha256,
        renders: build.renders.map(({ page, sha256: sha2562 }) => ({ page, sha256: sha2562 })),
        releasedRenders: build.releasedRenders.map(({ page, sha256: sha2562 }) => ({
          page,
          sha256: sha2562
        }))
      }),
      "utf8"
    )
  );
}
function rebaseCheatsheetBuildEvidence(build, directory) {
  const rebase = (artifact) => ({
    ...artifact,
    path: `${directory}/${artifact.path}`
  });
  return {
    id: build.id,
    source: rebase(build.source),
    pdf: rebase(build.pdf),
    releasedPdf: rebase(build.releasedPdf),
    aux: rebase(build.aux),
    log: rebase(build.log),
    pdfInfo: rebase(build.pdfInfo),
    fontXml: rebase(build.fontXml),
    fullXml: rebase(build.fullXml),
    renders: build.renders.map((render) => ({
      ...rebase(render),
      page: render.page
    })),
    releasedRenders: build.releasedRenders.map((render) => ({
      ...rebase(render),
      page: render.page
    }))
  };
}
function references(observation) {
  return observation.kind === "unknown" ? [] : observation.evidence;
}
function assertReference(observation, artifact, description) {
  if (observation.kind !== "unknown" && !observation.evidence.some(
    ({ path, sha256: sha2562 }) => path === artifact.path && sha2562 === artifact.sha256
  )) {
    throw new Error(`${description} must reference ${artifact.path}.`);
  }
}
function valueOrUnknown(observation, description, reasons) {
  if (observation.kind === "unknown") {
    reasons.push(`${description} is unknown: ${observation.reason}`);
    return void 0;
  }
  return observation.value;
}
function assertReleaseIdentity(measurement, release) {
  const identity = measurement.release;
  if (identity.artifactId !== release.manifest.artifact.id || identity.manifestSha256 !== release.manifestSha256 || identity.texSha256 !== release.manifest.release.texSha256 || identity.pdfSha256 !== release.manifest.release.pdfSha256) {
    throw new Error(
      "Measurements are stale or describe a different manifest/release TeX/PDF."
    );
  }
  if (measurement.build.id !== cheatsheetBuildEvidenceId(measurement.build) || measurement.build.source.sha256 !== identity.texSha256 || measurement.build.releasedPdf.sha256 !== identity.pdfSha256) {
    throw new Error(
      "Build evidence identity is stale or does not describe this release."
    );
  }
}
async function fitCheatsheetRelease(input) {
  const release = await loadCheatsheetEvidence(input);
  const measurement = parseCheatsheetMeasurementEvidence(
    JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await readFile5(input.measurementsPath)
      )
    )
  );
  assertReleaseIdentity(measurement, release);
  const { build, metrics } = measurement;
  const artifacts = [
    build.source,
    build.pdf,
    build.releasedPdf,
    build.aux,
    build.log,
    build.pdfInfo,
    build.fontXml,
    build.fullXml,
    ...build.renders,
    ...build.releasedRenders,
    ...Object.values(metrics).flatMap(references),
    ...measurement.columns.flatMap((column) => [
      ...references(column.geometry),
      ...references(column.continuation)
    ])
  ];
  const files = /* @__PURE__ */ new Map();
  for (const artifact of artifacts) {
    if (!artifact.path.startsWith(`${release.manifest.artifact.support}/`)) {
      throw new Error(
        `Retained evidence ${artifact.path} must be beneath artifact.support.`
      );
    }
    let bytes = files.get(artifact.path);
    if (bytes === void 0) {
      bytes = await readFile5(
        await resolveModuleFile(input.moduleRoot, artifact.path)
      );
      files.set(artifact.path, bytes);
    }
    if (bytes.length === 0 || sha256Bytes(bytes) !== artifact.sha256) {
      throw new Error(
        `Retained evidence ${artifact.path} is empty, stale or has the wrong SHA-256.`
      );
    }
  }
  const text2 = (artifact) => {
    const bytes = files.get(artifact.path);
    if (bytes === void 0)
      throw new Error(`Missing retained evidence ${artifact.path}.`);
    return bytes.toString("utf8");
  };
  const reportedPages = Number(
    /^Pages:\s+(\d+)$/mu.exec(text2(build.pdfInfo))?.[1]
  );
  if (!Number.isInteger(reportedPages) || reportedPages < 1) {
    throw new Error("Retained pdfinfo must report a positive page count.");
  }
  for (const [index, render] of build.renders.entries()) {
    const released = build.releasedRenders[index];
    if (render.page !== index + 1 || released?.page !== index + 1 || render.sha256 !== released.sha256) {
      throw new Error(
        "Fresh build and released renders must match for every sequential page."
      );
    }
  }
  if (build.renders.length !== reportedPages || build.releasedRenders.length !== reportedPages) {
    throw new Error(
      "Retained renders do not cover exactly the compiled pages."
    );
  }
  const expectedColumns = reportedPages * release.manifest.constraints.columns;
  if (measurement.columns.length !== expectedColumns) {
    throw new Error(
      "Measurements must describe every compiled page and column exactly once."
    );
  }
  const reasons = [];
  const pages = valueOrUnknown(metrics.pages, "Page count", reasons);
  const bodyPt = valueOrUnknown(metrics.bodyPt, "Body size", reasons);
  const overfullBoxes = valueOrUnknown(
    metrics.overfullBoxes,
    "Overfull box count",
    reasons
  );
  const missingGlyphs = valueOrUnknown(
    metrics.missingGlyphs,
    "Missing glyph count",
    reasons
  );
  assertReference(metrics.pages, build.pdfInfo, "Page count");
  assertReference(metrics.bodyPt, build.fontXml, "Body size");
  assertReference(metrics.overfullBoxes, build.log, "Overfull box count");
  assertReference(metrics.missingGlyphs, build.log, "Missing glyph count");
  const log = text2(build.log);
  const actualOverfull = [...log.matchAll(/Overfull \\[hv]box/gu)].length;
  const actualMissing = [...log.matchAll(/Missing character:/gu)].length;
  const actualBodyPt = dominantBodyPointSize(text2(build.fontXml));
  if (pages !== void 0 && pages !== reportedPages || bodyPt !== void 0 && (bodyPt <= 0 || Math.abs(bodyPt - actualBodyPt) > fontMeasurementTolerance) || overfullBoxes !== void 0 && overfullBoxes !== actualOverfull || missingGlyphs !== void 0 && missingGlyphs !== actualMissing) {
    throw new Error(
      "Numeric observations contradict the retained compiled PDF/log evidence."
    );
  }
  let unidentifiedContinuations = 0;
  let internalVoidBaselines = 0;
  let maximumColumnHeadMm = 0;
  let maximumColumnUnusedMm = 0;
  const columnIdentities = /* @__PURE__ */ new Set();
  const labels = new Set(
    [...text2(build.aux).matchAll(/\\newlabel\{([^{}]+)\}/gu)].map(
      (match) => match[1]
    )
  );
  for (const column of measurement.columns) {
    const identity = `page ${column.page}, column ${column.column}`;
    if (column.page > reportedPages || column.column > release.manifest.constraints.columns || columnIdentities.has(identity)) {
      throw new Error(`Invalid or duplicate ${identity}.`);
    }
    columnIdentities.add(identity);
    const render = build.releasedRenders[column.page - 1];
    if (render === void 0)
      throw new Error(`Missing render for ${identity}.`);
    assertReference(column.geometry, render, `Geometry for ${identity}`);
    assertReference(
      column.continuation,
      render,
      `Continuation for ${identity}`
    );
    const geometry = valueOrUnknown(
      column.geometry,
      `Geometry for ${identity}`,
      reasons
    );
    const continuation = valueOrUnknown(
      column.continuation,
      `Continuation for ${identity}`,
      reasons
    );
    if (geometry !== void 0) {
      internalVoidBaselines = Math.max(
        internalVoidBaselines,
        geometry.largestInternalGapBaselines
      );
      maximumColumnHeadMm = Math.max(
        maximumColumnHeadMm,
        geometry.contentTopMm - geometry.topMm
      );
      maximumColumnUnusedMm = Math.max(
        maximumColumnUnusedMm,
        geometry.bottomMm - geometry.contentBottomMm
      );
    }
    if (continuation?.status === "unidentified") unidentifiedContinuations += 1;
    if (continuation?.status === "identified") {
      assertReference(
        column.continuation,
        build.aux,
        `Identified continuation for ${identity}`
      );
      if (!labels.has(continuation.label))
        throw new Error(
          `Continuation label ${continuation.label} is absent from compiled AUX.`
        );
    }
  }
  const decision = pages === void 0 || bodyPt === void 0 || overfullBoxes === void 0 || missingGlyphs === void 0 || reasons.length > 0 ? { kind: "blocked", reasons } : planCheatsheetFit({
    constraints: release.manifest.constraints,
    coverage: release.coverage,
    denseFinals: usesDenseFinals(
      release.template,
      release.manifest.constraints.mode
    ),
    measurements: {
      pages,
      bodyPt,
      overfullBoxes,
      missingGlyphs,
      unidentifiedContinuations,
      internalVoidBaselines,
      initialColumnUnusedMm: maximumColumnHeadMm,
      finalColumnUnusedMm: maximumColumnUnusedMm
    }
  });
  return {
    ...decision,
    measurementEvidence: measurement,
    evidenceBoundary: "Artifact identities and numeric corroboration checked; retained manual/measured layout observations keep their declared method and do not establish machine measurement or semantic proof."
  };
}

// src/cheatsheet/portable-release.ts
import { execFile as execFile3 } from "node:child_process";
import {
  mkdir as mkdir2,
  mkdtemp,
  readdir as readdir2,
  readFile as readFile8,
  rm,
  writeFile as writeFile3
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename as basename2, join as join6 } from "node:path";
import { promisify as promisify3 } from "node:util";

// src/cheatsheet/portable-build.ts
import { execFile as execFile2 } from "node:child_process";
import { promisify as promisify2 } from "node:util";

// src/compilation/portable-latex.ts
import { readFile as readFile6, realpath as realpath3 } from "node:fs/promises";
import { dirname as dirname3, isAbsolute as isAbsolute3, join as join4, relative as relative3, resolve as resolve2, sep as sep3 } from "node:path";
async function observePortableLatex(input) {
  const { root, filename: filename2 } = input;
  const workspace = dirname3(root);
  const env = {
    PATH: input.toolPath,
    HOME: workspace,
    TMPDIR: workspace,
    TEXMFHOME: join4(workspace, "texmf-home"),
    TEXMFCONFIG: join4(workspace, "texmf-config"),
    TEXMFVAR: join4(workspace, "texmf-var"),
    openin_any: "p",
    openout_any: "p",
    shell_escape: "f"
  };
  const command2 = (tool, args) => input.command({ tool, args, cwd: root, env });
  const distributionRoots = [];
  for (const variable of [
    "TEXMFDIST",
    "TEXMFMAIN",
    "TEXMFDEBIAN",
    "TEXMFSYSVAR",
    "TEXMFSYSCONFIG"
  ]) {
    let path;
    try {
      path = (await command2("kpsewhich", [`-var-value=${variable}`])).trim();
    } catch (error) {
      if (variable !== "TEXMFDIST" && error instanceof Error && "code" in error && error.code === 1 && "stdout" in error && typeof error.stdout === "string" && error.stdout.trim() === "" && "stderr" in error && typeof error.stderr === "string" && error.stderr.trim() === "")
        continue;
      throw error;
    }
    if (path === "" && variable !== "TEXMFDIST") continue;
    if (!isAbsolute3(path))
      throw new Error(`TeX distribution path ${variable} is not absolute.`);
    try {
      distributionRoots.push(await realpath3(path));
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
        throw error;
    }
  }
  if (distributionRoots.length === 0)
    throw new Error("TeX distribution resources are unavailable.");
  const configurations = await Promise.all(
    (await command2("kpsewhich", ["-all", "texmf.cnf"])).trim().split(/\r?\n/u).filter(Boolean).map((path) => realpath3(path))
  );
  await command2("latexmk", [
    "-norc",
    "-pdf",
    "-bibtex-",
    "-interaction=nonstopmode",
    "-halt-on-error",
    "-no-shell-escape",
    "-recorder",
    "-auxdir=aux",
    `./${filename2}`
  ]);
  const recorder = await (input.readRecorder ?? readFile6)(
    join4(root, "aux", filename2.replace(/\.tex$/u, ".fls"))
  );
  const recordedPaths = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true
  }).decode(recorder);
  const buildRoot = await realpath3(root);
  const source = await realpath3(join4(root, filename2));
  const inputs = /* @__PURE__ */ new Set();
  for (const line of recordedPaths.split(/\r?\n/u)) {
    if (!line.startsWith("INPUT ")) continue;
    const input2 = await realpath3(resolve2(root, line.slice(6)));
    inputs.add(input2);
    if (!within(buildRoot, input2) && !distributionRoots.some((directory) => within(directory, input2)) && !configurations.includes(input2))
      throw new Error(
        `Portable release depends on an external input: ${input2}`
      );
  }
  if (!inputs.has(source))
    throw new Error("TeX recorder did not observe the release source.");
  return {
    source,
    inputs: [...inputs],
    distributionRoots,
    configurations,
    recorder
  };
}
function within(directory, path) {
  const suffix = relative3(directory, path);
  return suffix === "" || !isAbsolute3(suffix) && suffix !== ".." && !suffix.startsWith(`..${sep3}`);
}

// src/cheatsheet/portable-build.ts
var run2 = promisify2(execFile2);
async function compilePortableSource(root, filename2) {
  const evidence = await observePortableLatex({
    root,
    filename: filename2,
    toolPath: cheatsheetExecutablePath(),
    command: async ({ tool, args, cwd, env }) => (await run2(requireCheatsheetExecutable(tool), args, {
      cwd,
      env,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024
    })).stdout
  });
  return evidence.inputs.length;
}

// src/cheatsheet/retained-build.ts
import { copyFile, readFile as readFile7, writeFile as writeFile2 } from "node:fs/promises";
import { join as join5 } from "node:path";
async function joinWorkspaceJobs(jobs) {
  try {
    return await Promise.all(jobs);
  } catch (error) {
    await Promise.allSettled(jobs);
    throw error;
  }
}
async function retainCheatsheetBuild(input) {
  const copy = async (from, path, expectedSha256) => {
    const destination = join5(input.destination, path);
    await copyFile(from, destination);
    const sha2562 = sha256Bytes(await readFile7(destination));
    if (expectedSha256 !== void 0 && sha2562 !== expectedSha256)
      throw new Error(
        `Retained render ${path} differs from its observed SHA-256.`
      );
    return { path, sha256: sha2562 };
  };
  const save = async (body, path) => {
    await writeFile2(join5(input.destination, path), body, { flag: "wx" });
    return { path, sha256: sha256Bytes(Buffer.from(body, "utf8")) };
  };
  const copyRenders = (renders, prefix) => joinWorkspaceJobs(
    renders.map(async ({ path, page, sha256: sha2562 }) => ({
      ...await copy(path, `${prefix}-page-${page}.png`, sha2562),
      page
    }))
  );
  const artifacts = {
    source: await copy(input.source, "source.tex"),
    pdf: await copy(input.pdf, "built.pdf"),
    releasedPdf: await copy(input.releasedPdf, "released.pdf"),
    aux: await copy(input.aux, "build.aux"),
    log: await copy(input.log, "build.log"),
    pdfInfo: await save(input.pdfInfo, "pdfinfo.txt"),
    fontXml: await save(input.fontXml, "fonts.xml"),
    fullXml: await save(input.fullXml, "full.xml"),
    renders: await copyRenders(input.renders, "built"),
    releasedRenders: await copyRenders(input.releasedRenders, "released")
  };
  const build = { id: cheatsheetBuildEvidenceId(artifacts), ...artifacts };
  await save(`${JSON.stringify(build, null, 2)}
`, "build-identity.json");
  return build;
}

// src/cheatsheet/revision.ts
var environments2 = /* @__PURE__ */ new Set([
  "math",
  "displaymath",
  "equation",
  "align",
  "alignat",
  "gather",
  "multline",
  "eqnarray",
  "flalign",
  "split",
  "aligned",
  "alignedat",
  "gathered",
  "cases",
  "matrix",
  "pmatrix",
  "bmatrix",
  "Bmatrix",
  "vmatrix",
  "Vmatrix",
  "smallmatrix"
]);
function texEscaped(source, index) {
  let slashes = 0;
  for (let previous = index - 1; previous >= 0 && source[previous] === "\\"; previous--)
    slashes++;
  return slashes % 2 === 1;
}
function texGroupEnd(source, start) {
  if (source[start] !== "{")
    throw new Error("Expected a balanced TeX argument.");
  let depth = 1;
  for (let index = start + 1; index < source.length; index++) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      index = source.indexOf("\n", index);
      if (index < 0) break;
    }
    if (!texEscaped(source, index)) {
      if (source[index] === "{") depth++;
      if (source[index] === "}" && --depth === 0) return index + 1;
    }
  }
  throw new Error("Unbalanced TeX argument.");
}
function texArgumentStart(source, start) {
  let index = start;
  while (index < source.length) {
    if (/\s/u.test(source[index] ?? "")) {
      index++;
      continue;
    }
    if (source[index] === "%" && !texEscaped(source, index)) {
      const newline = source.indexOf("\n", index);
      if (newline < 0) return source.length;
      index = newline + 1;
      continue;
    }
    break;
  }
  return index;
}
function environmentEnd(source, start, environment) {
  for (let index = start; index < source.length; index++) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      index = source.indexOf("\n", index);
      if (index < 0) break;
      continue;
    }
    const command2 = /^\\end(?![A-Za-z])/u.exec(source.slice(index));
    if (command2 === null || texEscaped(source, index)) continue;
    const argument = texArgumentStart(source, index + command2[0].length);
    if (source[argument] !== "{")
      throw new Error("Unsupported end-environment argument.");
    const end = texGroupEnd(source, argument);
    if (source.slice(argument + 1, end - 1) === environment) return end;
  }
  throw new Error(`Unclosed mathematics environment ${environment}.`);
}
function delimiterEnd(source, start, opener, closer) {
  for (let index = start + opener.length; index < source.length; index++) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      index = source.indexOf("\n", index);
      if (index < 0) break;
    }
    if (source.startsWith(closer, index) && !texEscaped(source, index))
      return index + closer.length;
  }
  throw new Error(`Unclosed mathematics delimiter ${opener}.`);
}
function extractCheatsheetMathematics(source) {
  const spans = [];
  for (let index = 0; index < source.length; ) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      const newline = source.indexOf("\n", index);
      index = newline < 0 ? source.length : newline + 1;
      continue;
    }
    if (source.startsWith("\\verb", index) && !texEscaped(source, index)) {
      const match = /^\\verb\*?([^A-Za-z\s])/u.exec(source.slice(index));
      if (match?.[1]) {
        const end = source.indexOf(match[1], index + match[0].length);
        if (end < 0) throw new Error("Unclosed TeX verbatim token.");
        index = end + 1;
        continue;
      }
    }
    const begin = texEscaped(source, index) ? null : /^\\begin(?![A-Za-z])/u.exec(source.slice(index));
    const beginArgument = begin === null ? void 0 : texArgumentStart(source, index + begin[0].length);
    const beginEnd = beginArgument === void 0 ? void 0 : texGroupEnd(source, beginArgument);
    const environment = beginArgument === void 0 || beginEnd === void 0 ? void 0 : source.slice(beginArgument + 1, beginEnd - 1);
    if (begin !== null && environment !== void 0 && !texEscaped(source, index)) {
      if (["verbatim", "verbatim*", "lstlisting", "minted"].includes(environment)) {
        const end = source.indexOf(`\\end{${environment}}`, beginEnd);
        if (end < 0)
          throw new Error(`Unclosed verbatim environment ${environment}.`);
        index = end + environment.length + 6;
        continue;
      }
      if (environments2.has(environment.replace(/\*$/u, ""))) {
        const end = environmentEnd(
          source,
          beginEnd ?? index + begin[0].length,
          environment
        );
        spans.push({
          start: index,
          end,
          text: source.slice(index, end),
          kind: "environment"
        });
        index = end;
        continue;
      }
    }
    let opener;
    let closer;
    if (!texEscaped(source, index)) {
      if (source[index] === "$")
        opener = closer = source.startsWith("$$", index) ? "$$" : "$";
      else if (source.startsWith("\\(", index)) {
        opener = "\\(";
        closer = "\\)";
      } else if (source.startsWith("\\[", index)) {
        opener = "\\[";
        closer = "\\]";
      } else if (/^\\ensuremath(?![A-Za-z])/u.test(source.slice(index))) {
        const end = texGroupEnd(
          source,
          texArgumentStart(source, index + "\\ensuremath".length)
        );
        spans.push({
          start: index,
          end,
          text: source.slice(index, end),
          kind: "expression"
        });
        index = end;
        continue;
      }
    }
    if (opener !== void 0 && closer !== void 0) {
      const end = delimiterEnd(source, index, opener, closer);
      spans.push({
        start: index,
        end,
        text: source.slice(index, end),
        kind: "expression"
      });
      index = end;
    } else index++;
  }
  return spans;
}
function assertCheatsheetMathematicsPreserved(input) {
  const baseline = extractCheatsheetMathematics(input.baseline).map(
    (span) => span.text
  );
  const candidate = extractCheatsheetMathematics(input.candidate).map(
    (span) => span.text
  );
  let position = 0;
  for (const [index, expression] of baseline.entries()) {
    if (input.policy === "preserve-existing") {
      while (position < candidate.length && candidate[position] !== expression)
        position++;
    }
    if (candidate[position] !== expression)
      throw new Error(
        `Mathematics preservation failed at expression ${index + 1}: a complete source expression changed, disappeared or moved.`
      );
    position++;
  }
  if (input.policy !== "preserve-existing" && position !== candidate.length)
    throw new Error(
      "Mathematics preservation failed: candidate adds source expressions under the exact policy."
    );
  return {
    expressions: baseline.length,
    candidateExpressions: candidate.length,
    mathematicsSha256: sha256(JSON.stringify(baseline)),
    scope: "Exact ordered source mathematics only; macro meanings, hypotheses and semantic proof validity require independent review. Selected solver fingerprints do not repair semantic drift."
  };
}

// src/cheatsheet/structure.ts
var explanationArguments = { Proof: 1, Worked: 4, QuestionPart: 5 };
var explanationCue = /\\(?:KeyTerm|Method|Hypothesis|Result|Conclusion|Pitfall|KeyFormula)(?![A-Za-z@])\*?\s*\{\s*[^}\s]/gu;
function assertCheatsheetExplanationCues(source) {
  const uncommented = source.replace(
    /(^|[^\\])(?:\\\\)*%[^\n]*/gmu,
    (comment) => comment.slice(0, comment.indexOf("%"))
  );
  const document = /\\begin\s*\{document\}/u.exec(uncommented);
  if (!document) return;
  const remaining = uncommented.slice(document.index + document[0].length);
  const end = /\\end\s*\{document\}/u.exec(remaining);
  const body = remaining.slice(0, end?.index);
  function argumentsAt(start, count) {
    const groups = [];
    let end2 = start;
    for (let index = 0; index < count; index++) {
      const brace = texArgumentStart(body, end2);
      if (body[brace] !== "{") return groups;
      end2 = texGroupEnd(body, brace);
      groups.push({
        start: brace + 1,
        end: end2 - 1,
        text: body.slice(brace + 1, end2 - 1)
      });
    }
    return groups;
  }
  const highlights = [
    ...body.matchAll(/\\(HighlightTag|PassageHighlight)(?![A-Za-z@])/gu)
  ].flatMap((match) => {
    if (texEscaped(body, match.index)) return [];
    const [role, content] = argumentsAt(match.index + match[0].length, 2);
    if (!role || !content || !content.text.trim()) return [];
    const prior = body.slice(Math.max(0, match.index - 24), match.index);
    const name = role.text.trim();
    if (/^\s*\d+(?:\.\d+)*\.?\s*$/u.test(content.text) && (/^(?:theorem|lemma|exercise|paper)$/u.test(name) || /\b(?:Def|Thm|Lem|Prop|Ex|Eg)\.?\s*$/iu.test(prior))) {
      throw new Error(
        "A highlight contains only the number of a typed item. Tag the complete label, including its type."
      );
    }
    return name === "paper" || /^\s*(?:Pf|Sol|Proof|Solution)\.?\s*$/iu.test(content.text) ? [] : [{ ...content, passage: match[1] === "PassageHighlight" }];
  });
  for (const match of body.matchAll(
    /\\(Proof|Worked|QuestionPart)(?![A-Za-z@])/gu
  )) {
    if (texEscaped(body, match.index)) continue;
    const count = explanationArguments[match[1]];
    const arguments_ = argumentsAt(match.index + match[0].length, count);
    const explanation = arguments_[count - 1];
    if (!explanation) continue;
    const emphasized = highlights.some(
      (highlight) => highlight.start >= explanation.start && highlight.end <= explanation.end || highlight.passage && highlight.start <= explanation.start && highlight.end >= explanation.end
    );
    const inline = [...explanation.text.matchAll(explanationCue)].some(
      (cue) => !texEscaped(explanation.text, cue.index)
    );
    if (!emphasized && !inline) {
      const identity = match[1] === "Proof" ? explanation.text.trim().replace(/\s+/gu, " ").slice(0, 60) : arguments_[0]?.text.trim().slice(0, 60);
      throw new Error(
        `\\${match[1]} ${identity ?? ""} needs a semantic color cue inside the explanation body.`
      );
    }
  }
}
function assertCheatsheetParagraphStructure(source) {
  const definition = /\\(?:re)?newcommand\s*\{\\KeepBlock\}\s*\[1\]\s*\{\s*\\par\s*\\noindent\b/u;
  if (!definition.test(source)) return;
  for (const match of source.matchAll(/\\KeepBlock\s*\{/gu)) {
    let depth = 1;
    const start = (match.index ?? 0) + match[0].length;
    for (let index = start; index < source.length && depth > 0; index += 1) {
      if (source[index] === "\\") {
        index += 1;
        continue;
      }
      if (source[index] === "{") depth += 1;
      if (source[index] === "}") depth -= 1;
      if (depth === 0 && /\\KeepBlock\s*\{/u.test(source.slice(start, index)))
        throw new Error(
          "Nested KeepBlock uses a paragraph-opening noindent. Remove that wrapper's empty paragraph before fitting or reducing font size."
        );
    }
  }
}

// src/cheatsheet/portable-release.ts
var run3 = promisify3(execFile3);
async function command(executable, arguments_, cwd) {
  const result = await run3(
    requireCheatsheetExecutable(executable),
    arguments_,
    {
      env: { ...process.env, PATH: cheatsheetExecutablePath() },
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024
    }
  );
  return result.stdout;
}
function pagesFrom(pdfinfo) {
  const match = /^Pages:\s+(\d+)$/mu.exec(pdfinfo);
  if (match?.[1] === void 0) {
    throw new Error("pdfinfo did not report a page count.");
  }
  return Number(match[1]);
}
async function portraitA4Info({
  pdf,
  cwd,
  label
}) {
  const pageCount = pagesFrom(await command("pdfinfo", [pdf], cwd));
  if (pageCount < 1) throw new Error(`${label} has no pages.`);
  const pdfinfo = await command(
    "pdfinfo",
    ["-f", "1", "-l", String(pageCount), "-box", pdf],
    cwd
  );
  const sizes = [...pdfinfo.matchAll(/^Page\s+(\d+) size:\s+(.+)$/gmu)];
  const rotations = [...pdfinfo.matchAll(/^Page\s+(\d+) rot:\s+(-?\d+)$/gmu)];
  if (sizes.length !== pageCount || rotations.length !== pageCount)
    throw new Error(`${label} has incomplete per-page geometry evidence.`);
  for (let index = 0; index < pageCount; index += 1) {
    const page = String(index + 1);
    if (sizes[index]?.[1] !== page || rotations[index]?.[1] !== page || !/^595\.\d+ x 841\.\d+ pts \(A4\)$/u.test(sizes[index]?.[2] ?? "") || Number(rotations[index]?.[2]) % 180 !== 0)
      throw new Error(`${label} page ${page} is not portrait A4.`);
  }
  return { pdfinfo, pageCount };
}
function assertPageLimit(pages, constraints) {
  if (constraints.pages.exact !== void 0 && pages !== constraints.pages.exact) {
    throw new Error(
      `Release has ${pages} pages; expected exactly ${constraints.pages.exact}.`
    );
  }
  if (constraints.pages.maximum !== void 0 && pages > constraints.pages.maximum) {
    throw new Error(
      `Release has ${pages} pages; maximum is ${constraints.pages.maximum}.`
    );
  }
}
function fontsAreEmbedded(pdffonts) {
  const resources = pdffonts.trimEnd().split(/\r?\n/u).slice(2);
  return resources.length > 0 && resources.every(
    (line) => /\s+yes\s+(?:yes|no)\s+(?:yes|no)\s+\d+\s+\d+\s*$/u.test(line)
  );
}
function numberedRenderPaths(names, root, prefix, extension, pageCount) {
  const start = `${prefix}-`;
  const end = `.${extension}`;
  const numbered = names.filter((name) => name.startsWith(start) && name.endsWith(end)).map((name) => ({
    name,
    page: Number(/^\d+$/u.exec(name.slice(start.length, -end.length))?.[0])
  }));
  numbered.sort((left, right) => left.page - right.page);
  if (numbered.length !== pageCount || numbered.some(({ page }, index) => page !== index + 1))
    throw new Error(
      `Incomplete ${prefix} render: expected pages 1 through ${pageCount}.`
    );
  return numbered.map(({ name }) => join6(root, name));
}
function readRenderedPages(paths) {
  return joinWorkspaceJobs(
    paths.map(async (path, index) => ({
      page: index + 1,
      path,
      sha256: sha256Bytes(await readFile8(path))
    }))
  );
}
async function verifyRenderedBody(root, pdf, pageCount, layout, checkDenseInteriors) {
  await command("pdftoppm", ["-r", "90", pdf, "body-proof"], root);
  const paths = numberedRenderPaths(
    await readdir2(root),
    root,
    "body-proof",
    "ppm",
    pageCount
  );
  for (const [index, path] of paths.entries()) {
    const raster = await readFile8(path);
    const header = /^P6\n(\d+) (\d+)\n255\n/u.exec(
      raster.subarray(0, 64).toString("ascii")
    );
    const width = Number(header?.[1]);
    const height = Number(header?.[2]);
    const start = header?.[0].length ?? 0;
    if (!header || width < 1 || height < 1 || raster.length !== start + width * height * 3) {
      throw new Error(`Invalid body render for PDF page ${index + 1}.`);
    }
    if (checkDenseInteriors)
      assertDenseColumnInteriors(
        raster.subarray(start),
        width,
        height,
        index + 1
      );
    const top = Math.round((layout?.marginsMm.top ?? 0) * height / 297);
    const bottom = height - Math.round((layout?.marginsMm.bottom ?? 0) * height / 297);
    const left = Math.round((layout?.marginsMm.left ?? 0) * width / 210);
    const right = width - Math.round((layout?.marginsMm.right ?? 0) * width / 210);
    let hasColor = false;
    for (let y = top; y < bottom && !hasColor; y++) {
      for (let x = left; x < right; x++) {
        const offset = start + (y * width + x) * 3;
        const r = raster[offset];
        const g = raster[offset + 1];
        const b = raster[offset + 2];
        if (Math.max(r, g, b) - Math.min(r, g, b) > 12) {
          hasColor = true;
          break;
        }
      }
    }
    if (!hasColor)
      throw new Error(
        `PDF page ${index + 1} has no visible color in its checked area.`
      );
  }
}
async function verifyPortableCheatsheetRelease(input) {
  const template = assertCanonicalCheatsheetTemplate({
    source: input.source,
    constraints: input.constraints,
    required: input.requireCanonicalTemplate ?? true
  });
  assertCheatsheetParagraphStructure(input.source);
  if (input.constraints.color === "color")
    assertCheatsheetExplanationCues(input.source);
  if (/\\(?:resizebox|scalebox)\b/u.test(input.source)) {
    throw new Error("Release source uses hidden geometric scaling.");
  }
  if (input.evidenceDestination !== void 0)
    await mkdir2(input.evidenceDestination);
  const workspace = await mkdtemp(join6(tmpdir(), "cheatsheet-portable-"));
  try {
    const buildRoot = join6(workspace, "build");
    const referenceRoot = join6(workspace, "reference");
    const renderRoot = join6(workspace, "renders");
    const texName = basename2(input.filename);
    if (!texName.endsWith(".tex")) {
      throw new Error("Release filename must end in .tex.");
    }
    const builtPdfName = texName.replace(/\.tex$/u, ".pdf");
    await joinWorkspaceJobs([
      mkdir2(join6(buildRoot, "aux"), { recursive: true }),
      mkdir2(referenceRoot),
      mkdir2(renderRoot)
    ]);
    const referencePdf = join6(referenceRoot, "released.pdf");
    await joinWorkspaceJobs([
      writeFile3(join6(buildRoot, texName), input.source, "utf8"),
      writeFile3(referencePdf, input.releasedPdf)
    ]);
    const recordedInputs = await compilePortableSource(buildRoot, texName);
    const latexLog = await readFile8(
      join6(buildRoot, "aux", texName.replace(/\.tex$/u, ".log")),
      "utf8"
    );
    if ((input.requiredLabels?.length ?? 0) > 0) {
      const auxiliary = await readFile8(
        join6(buildRoot, "aux", texName.replace(/\.tex$/u, ".aux")),
        "utf8"
      );
      const compiledLabels = new Set(
        [...auxiliary.matchAll(/\\newlabel\{([^{}]+)\}/gu)].map(
          (match) => match[1]
        )
      );
      for (const label of input.requiredLabels ?? []) {
        if (!compiledLabels.has(label))
          throw new Error(
            `Included artifact label ${label} is absent from compiled auxiliary evidence.`
          );
      }
    }
    if (/Overfull \\[hv]box|Missing character:/u.test(latexLog)) {
      throw new Error(
        "Isolated build reports an overfull box or missing glyph."
      );
    }
    if (/undefined references|Reference .+ undefined|pdfTeX warning \(dest\):/u.test(
      latexLog.replace(/\s+/gu, " ")
    ))
      throw new Error(
        "Isolated build has unresolved references or PDF destinations."
      );
    const declaredBodyPointSize = /^CHEATSHEET-BODY-PT=([0-9]+(?:\.[0-9]+)?)$/mu.exec(latexLog)?.[1];
    if (input.constraints.mode !== void 0) {
      const declarations = [
        ["LAYOUT", input.constraints.mode],
        ["COLUMNS", String(input.constraints.columns)]
      ];
      for (const [field, expected] of declarations) {
        const values = [
          ...latexLog.matchAll(new RegExp(`^CHEATSHEET-${field}=(.+)$`, "gmu"))
        ].map((match) => match[1]);
        if (values.length === 0 || values.some((value) => value !== expected))
          throw new Error(
            `Isolated build must report CHEATSHEET-${field}=${expected}.`
          );
      }
      const nativeSize = Number(declaredBodyPointSize);
      if (!Number.isFinite(nativeSize) || nativeSize < input.constraints.bodyPt.floor || nativeSize > input.constraints.bodyPt.preferred)
        throw new Error(
          "Isolated build must declare a native size within its layout constraints."
        );
    }
    const builtPdf = join6(buildRoot, builtPdfName);
    const fontXml = await command(
      "pdftohtml",
      [
        "-xml",
        "-i",
        "-q",
        "-zoom",
        String(fontMeasurementZoom),
        "-noroundcoord",
        "-stdout",
        builtPdf
      ],
      buildRoot
    );
    const bodyPointSize = dominantBodyPointSize(fontXml);
    const mathFontLines = [
      ...latexLog.matchAll(
        /^CHEATSHEET-(TEXT|SCRIPT|SCRIPTSCRIPT)FONT3=(.+)$/gmu
      )
    ];
    const mathSizes = mathFontLines.slice(-3).map(
      (match) => Number(/ at ([0-9.]+)pt$/u.exec(match[2] ?? "")?.[1] ?? 10)
    );
    if (mathFontLines.length > 0 && (mathSizes.length !== 3 || Math.abs((mathSizes[0] ?? 0) - bodyPointSize) > fontMeasurementTolerance || (mathSizes[1] ?? 0) > (mathSizes[0] ?? 0) || (mathSizes[2] ?? 0) > (mathSizes[1] ?? 0) || mathSizes.some((size) => !Number.isFinite(size) || size <= 0)))
      throw new Error(
        "Reported native mathematics extension fonts do not match body/script sizing."
      );
    const fullXml = await command(
      "pdftohtml",
      [
        "-xml",
        "-hidden",
        "-i",
        "-q",
        "-zoom",
        String(fontMeasurementZoom),
        "-noroundcoord",
        "-stdout",
        builtPdf
      ],
      buildRoot
    );
    const boundaries = inspectPdfBoundaries(fullXml, input.constraints.layout);
    if (declaredBodyPointSize !== void 0 && Math.abs(bodyPointSize - Number(declaredBodyPointSize)) > fontMeasurementTolerance) {
      throw new Error(
        `Declared body size ${declaredBodyPointSize}pt does not match the PDF's dominant text size ${bodyPointSize}pt.`
      );
    }
    if (bodyPointSize + fontMeasurementTolerance < input.constraints.bodyPt.floor) {
      throw new Error(
        `Release body size ${bodyPointSize}pt is below the ${input.constraints.bodyPt.floor}pt floor.`
      );
    }
    const { pdfinfo, pageCount } = await portraitA4Info({
      pdf: builtPdf,
      cwd: buildRoot,
      label: "Rebuilt PDF"
    });
    assertPageLimit(pageCount, input.constraints);
    const filledColumns = usesDenseFinals(template, input.constraints.mode) ? assertDenseColumnFill(
      await command("pdftotext", ["-bbox", builtPdf, "-"], buildRoot),
      pageCount
    ) : void 0;
    const releasedGeometry = await portraitA4Info({
      pdf: referencePdf,
      cwd: referenceRoot,
      label: "Released PDF"
    });
    if (releasedGeometry.pageCount !== pageCount)
      throw new Error("Released PDF does not match the isolated source build.");
    const [builtFonts, releasedFonts] = await joinWorkspaceJobs([
      command("pdffonts", [builtPdf], buildRoot),
      command("pdffonts", [referencePdf], referenceRoot)
    ]);
    if (!fontsAreEmbedded(builtFonts))
      throw new Error(
        "The isolated PDF has no font evidence or an unembedded font."
      );
    if (!fontsAreEmbedded(releasedFonts))
      throw new Error(
        "The released PDF has no font evidence or an unembedded font."
      );
    const [builtText, releasedText] = await joinWorkspaceJobs([
      command("pdftotext", ["-layout", builtPdf, "-"], buildRoot),
      command("pdftotext", ["-layout", referencePdf, "-"], referenceRoot)
    ]);
    await joinWorkspaceJobs([
      command("pdftoppm", ["-png", "-r", "180", builtPdf, "built"], renderRoot),
      command(
        "pdftoppm",
        ["-png", "-r", "180", referencePdf, "released"],
        renderRoot
      )
    ]);
    const renderNames = await readdir2(renderRoot);
    const builtPaths = numberedRenderPaths(
      renderNames,
      renderRoot,
      "built",
      "png",
      pageCount
    );
    const releasedPaths = numberedRenderPaths(
      renderNames,
      renderRoot,
      "released",
      "png",
      releasedGeometry.pageCount
    );
    const [builtRenders, releasedRenders] = await joinWorkspaceJobs([
      readRenderedPages(builtPaths),
      readRenderedPages(releasedPaths)
    ]);
    const textMatches = builtText === releasedText;
    const rendersMatch = builtRenders.every(
      ({ sha256: sha2562 }, index) => sha2562 === releasedRenders[index]?.sha256
    );
    if (!textMatches || !rendersMatch) {
      throw new Error("Released PDF does not match the isolated source build.");
    }
    const checkDenseInteriors = filledColumns !== void 0 && template.status === "canonical";
    if (input.constraints.color === "color") {
      await verifyRenderedBody(
        renderRoot,
        referencePdf,
        pageCount,
        input.constraints.layout,
        checkDenseInteriors
      );
    }
    const builtPdfBytes = await readFile8(builtPdf);
    const buildEvidence = input.evidenceDestination === void 0 ? void 0 : await retainCheatsheetBuild({
      destination: input.evidenceDestination,
      source: join6(buildRoot, texName),
      pdf: builtPdf,
      releasedPdf: referencePdf,
      aux: join6(buildRoot, "aux", texName.replace(/\.tex$/u, ".aux")),
      log: join6(buildRoot, "aux", texName.replace(/\.tex$/u, ".log")),
      pdfInfo: pdfinfo,
      fontXml,
      fullXml,
      renders: builtRenders,
      releasedRenders
    });
    const verification = {
      ...buildEvidence === void 0 ? {} : { buildEvidence },
      texSha256: sha256Bytes(Buffer.from(input.source, "utf8")),
      pdfSha256: sha256Bytes(input.releasedPdf),
      pageCount,
      fontsEmbedded: true,
      textMatches,
      rendersMatch,
      isolatedBuild: true,
      evidence: [
        ...filledColumns === void 0 ? [] : [
          `${filledColumns} dense columns fill both edges within ${denseColumnEdgeToleranceMm} mm`
        ],
        ...checkDenseInteriors ? [
          `${filledColumns} dense column interiors checked at 90 dpi for blank bands over ${denseInternalBandLimitMm.toFixed(1)} mm`
        ] : [],
        template.status === "canonical" ? `canonical template ${template.id} SHA-256 ${template.sha256}` : "Historical compatibility: canonical-template adoption is not established",
        `isolated ${texName} compiled`,
        `${recordedInputs} recorded inputs confined to the release workspace and installed TeX distribution`,
        `${pageCount} portrait A4 page${pageCount === 1 ? "" : "s"}`,
        "all rebuilt PDF fonts embedded",
        "all released PDF fonts embedded",
        mathFontLines.length === 0 ? "Native mathematics extension-font diagnostics absent; requires font/visual inspection" : mathFontLines.map((match) => match[0]).join("; "),
        `${boundaries.textBoxes} full XML text boxes checked against page bounds; header/footer geometry ${boundaries.furnitureChecked ? "checked" : "not declared, requires visual review"}`,
        `${input.requiredLabels?.length ?? 0} declared included labels checked against compiled auxiliary evidence`,
        declaredBodyPointSize === void 0 ? `PDF dominant text size ${bodyPointSize}pt (measurement tolerance ${fontMeasurementTolerance}pt)` : `PDF dominant text size ${bodyPointSize}pt corroborates declared body size ${declaredBodyPointSize}pt`,
        "extracted text and 180 dpi renders match released PDF",
        ...input.constraints.color === "color" ? [
          `visible color found on every page${input.constraints.layout ? " within declared body margins" : ""}`
        ] : [],
        `rebuilt PDF bytes ${sha256Bytes(builtPdfBytes)}`
      ]
    };
    if (input.evidenceDestination !== void 0)
      await writeFile3(
        join6(input.evidenceDestination, "verification.json"),
        `${JSON.stringify(verification, null, 2)}
`,
        { flag: "wx" }
      );
    return verification;
  } catch (error) {
    if (input.evidenceDestination !== void 0)
      await writeFile3(
        join6(input.evidenceDestination, "failure.json"),
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error)
        }),
        { flag: "wx" }
      );
    throw error;
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

// src/cheatsheet/prepare.ts
import { createHash as createHash2 } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat as lstat2, opendir, realpath as realpath4 } from "node:fs/promises";
import { extname, join as join7, posix } from "node:path";

// src/contract/pinned-documents.ts
var pinnedDocumentPaths = {
  agents: "AGENTS.md",
  structureAndNaming: "docs/00 Structure and Naming.md",
  curationProcedure: "docs/10 Curation Procedure.md",
  teachingProcedure: "docs/20 Teaching Procedure.md",
  textbookProcedure: "docs/30 Textbook Procedure.md",
  cheatsheetProcedure: "docs/40 Cheatsheet Procedure.md",
  teachingPreferences: "70 Learning/templates/preferences.md"
};
var pinnedDocumentNames = Object.keys(
  pinnedDocumentPaths
);

// src/contract/task-register.ts
var taskRegisterPath = "00 Module Admin/30 Task Register.json";
var moduleTaskProvenanceKeys = [
  "assessment",
  "source",
  "milestone"
];
var researchTaskProvenanceKeys = [
  ...moduleTaskProvenanceKeys,
  "claim",
  "meeting",
  "deliverable"
];

// src/contract/textbook-register.ts
var textbookRegisterPath = "00 Module Admin/50 Textbook Register.json";

// src/conformance/control-paths.ts
var writtenControlPaths = {
  profile: "00 Module Admin/00 Module Profile.md",
  definition: "00 Module Admin/10 Module Definition.json",
  curationRegister: "00 Module Admin/20 Curation Register.jsonl",
  taskRegister: taskRegisterPath,
  sourceMap: "00 Module Admin/40 Source Map.json",
  textbookRegister: textbookRegisterPath
};
var moduleControlPaths = {
  ...writtenControlPaths,
  ...pinnedDocumentPaths
};

// src/conformance/definition-shape.ts
import { isAbsolute as isAbsolute4, win32 } from "node:path";

// src/contract/academic-name.ts
var fullYear = /^[1-9][0-9]{3}$/u;
function isAcademicYear(value) {
  return /^[1-9][0-9]{3}-[1-9][0-9]{3}$/u.test(value) && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1;
}
function sittingYear(offering, value, semester = value === void 0 ? offering.semester : void 0) {
  const printed = (value ?? offering.academicYear).trim().replace(/^AY\s*/iu, "");
  if (fullYear.test(printed)) return printed;
  const pair = /^(\d{2}|\d{4})\s*[-/–—−_]\s*(\d{2}|\d{4})$/u.exec(printed);
  if (!pair || semester !== 1 && semester !== 2)
    throw new Error(
      "Supply a printed year or consecutive academic years and S1 or S2."
    );
  const [, first = "", second = ""] = pair;
  const anchor = Number(offering.academicYear.slice(0, 4));
  const start = first.length === 4 ? Number(first) : second.length === 4 ? Number(second) - 1 : Math.round((anchor - Number(first)) / 100) * 100 + Number(first);
  const end = start + 1;
  if (!fullYear.test(String(start)) || !fullYear.test(String(end)) || !String(start).endsWith(first) || !String(end).endsWith(second))
    throw new Error("The printed academic years must be consecutive.");
  return String(semester === 1 ? start : end);
}

// src/tasks/do-date.ts
function isDoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

// src/conformance/rule-enforcement.ts
var contractRuleEnforcement = {
  "MF-ADMIN-001": "deterministic",
  "MF-AGENTS-001": "deterministic",
  "MF-AGENTS-002": "deterministic",
  "MF-AGENTS-003": "judgment",
  "MF-AGENTS-004": "deterministic",
  "MF-ASSESSMENTS-001": "deterministic",
  "MF-AUDIT-001": "deterministic",
  "MF-AUDIT-002": "deterministic",
  "MF-AUDIT-003": "deterministic",
  "MF-CHEATSHEET-001": "deterministic",
  "MF-CHEATSHEET-002": "deterministic",
  "MF-CHEATSHEET-003": "deterministic",
  "MF-CHEATSHEET-004": "judgment",
  "MF-CHEATSHEET-005": "deterministic",
  "MF-CHEATSHEET-006": "judgment",
  "MF-CURATION-001": "deterministic",
  "MF-CURATION-002": "judgment",
  "MF-CURATION-003": "judgment",
  "MF-CURATION-004": "judgment",
  "MF-CURATION-006": "judgment",
  "MF-DEFINITION-001": "deterministic",
  "MF-DEFINITION-002": "deterministic",
  "MF-DOCS-001": "deterministic",
  "MF-LATEX-001": "deterministic",
  "MF-LEARNING-001": "deterministic",
  "MF-LEARNING-002": "deterministic",
  "MF-NAMING-001": "deterministic",
  "MF-NAMING-002": "deterministic",
  "MF-OPEN-001": "deterministic",
  "MF-PROFILE-001": "deterministic",
  "MF-PROFILE-002": "judgment",
  "MF-PROFILE-003": "deterministic",
  "MF-ROOT-001": "deterministic",
  "MF-ROOT-002": "deterministic",
  "MF-ROOT-003": "deterministic",
  "MF-SEED-001": "judgment",
  "MF-SEED-002": "deterministic",
  "MF-SEED-003": "deterministic",
  "MF-TASKS-001": "deterministic",
  "MF-TEXTBOOK-001": "deterministic",
  "MF-TEXTBOOK-002": "deterministic",
  "MF-TEXTBOOK-003": "deterministic",
  "MF-TEXTBOOK-004": "deterministic",
  "MF-TRANSITION-001": "judgment",
  "MF-TUTORIALS-001": "deterministic",
  "MF-UNIVERSAL-001": "deterministic",
  "MF-WORKSPACES-001": "deterministic"
};
function enforcementForRule(ruleId) {
  return contractRuleEnforcement[ruleId];
}

// src/conformance/value-shape.ts
function isRecord(value) {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function nonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}
function isDirectoryName(value) {
  return nonEmptyString(value) && value !== "." && value !== ".." && !value.includes("/") && !value.includes("\\");
}

// src/conformance/definition-shape.ts
var contextualAssessments = [
  "quizzes",
  "tests",
  "assignments"
];
var contextualWorkspaces = ["projects", "labs"];
function readDefinitionIdentity(value) {
  return readIdentity(value, (term) => typeof term === "number");
}
function readIdentity(value, isSemester) {
  const module = value.module;
  const offering = value.offering;
  if (!isRecord(module) || !isRecord(offering) || !nonEmptyString(module.code) || !nonEmptyString(module.title) || !nonEmptyString(offering.academic_year) || !isSemester(offering.semester)) {
    return void 0;
  }
  return {
    code: module.code,
    title: module.title,
    academicYear: offering.academic_year,
    semester: offering.semester
  };
}
function validateDefinitionShape(value, identity) {
  return [
    ...validateDeclaredFields(value),
    ...validatePortableValues(value),
    ...validateIdentityAndOffering(value, identity),
    ...validateStructure(value.structure),
    ...validateEvidence(value.evidence),
    ...validateExceptions(value.exceptions)
  ];
}
function validateDeclaredFields(value) {
  const problems = undeclaredFields(value, "Definition", [
    "schema_version",
    "contract_version",
    "module",
    "offering",
    "structure",
    "evidence",
    "exceptions"
  ]);
  if (isRecord(value.module)) {
    problems.push(
      ...undeclaredFields(value.module, "module", ["code", "title"])
    );
  }
  if (isRecord(value.offering)) {
    problems.push(
      ...undeclaredFields(value.offering, "offering", [
        "academic_year",
        "semester",
        "status"
      ])
    );
  }
  if (isRecord(value.structure)) {
    problems.push(
      ...undeclaredFields(value.structure, "structure", [
        "tutorials",
        "assessments",
        "projects",
        "labs",
        "resource_categories"
      ])
    );
    if (isRecord(value.structure.tutorials)) {
      problems.push(
        ...undeclaredFields(value.structure.tutorials, "structure.tutorials", [
          "layout",
          "groups",
          "evidence"
        ])
      );
    }
    if (isRecord(value.structure.assessments)) {
      problems.push(
        ...undeclaredFields(
          value.structure.assessments,
          "structure.assessments",
          [...contextualAssessments]
        )
      );
      for (const category of contextualAssessments) {
        const declaration = value.structure.assessments[category];
        if (isRecord(declaration)) {
          problems.push(
            ...undeclaredFields(
              declaration,
              `structure.assessments.${category}`,
              ["enabled", "evidence"]
            )
          );
        }
      }
    }
    for (const workspace of contextualWorkspaces) {
      const declaration = value.structure[workspace];
      if (isRecord(declaration)) {
        problems.push(
          ...undeclaredFields(declaration, `structure.${workspace}`, [
            "enabled",
            "evidence"
          ])
        );
      }
    }
    if (Array.isArray(value.structure.resource_categories)) {
      for (const [
        index,
        category
      ] of value.structure.resource_categories.entries()) {
        if (isRecord(category)) {
          problems.push(
            ...undeclaredFields(
              category,
              `structure.resource_categories[${index}]`,
              ["name", "evidence"]
            )
          );
        }
      }
    }
  }
  if (isRecord(value.evidence)) {
    for (const [name, item] of Object.entries(value.evidence)) {
      if (isRecord(item)) {
        problems.push(
          ...undeclaredFields(item, `evidence.${name}`, [
            "source",
            "checked_at"
          ])
        );
      }
    }
  }
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      if (isRecord(exception)) {
        problems.push(
          ...undeclaredFields(exception, `exceptions[${index}]`, [
            "rule",
            "reason",
            "evidence"
          ])
        );
      }
    }
  }
  return problems;
}
function undeclaredFields(value, location, allowed) {
  const allowedFields = new Set(allowed);
  return Object.keys(value).filter((field) => !allowedFields.has(field)).sort().map((field) => `${location} has undeclared field ${field}.`);
}
function validatePortableValues(value, location = "Definition") {
  if (typeof value === "string") {
    return isAbsolute4(value) || win32.isAbsolute(value) || value.startsWith("~/") ? [
      `${location} contains absolute personal path ${JSON.stringify(value)}.`
    ] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap(
      (item, index) => validatePortableValues(item, `${location}[${index}]`)
    );
  }
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(
    ([field, item]) => validatePortableValues(item, `${location}.${field}`)
  );
}
function validateIdentityAndOffering(value, identity) {
  if (identity === void 0) {
    return [
      "module.code, module.title, offering.academic_year, and numeric offering.semester are required."
    ];
  }
  const problems = identity.semester === "unknown" ? validateNonSemesterIdentity(identity, value.exceptions) : validateCourseIdentity(identity);
  const offering = value.offering;
  if (!isRecord(offering) || typeof offering.status !== "string" || !["active", "past", "future"].includes(offering.status)) {
    problems.push("offering.status must be active, past, or future.");
  }
  return problems;
}
function validateCourseIdentity(identity) {
  const problems = [];
  if (!/^[A-Z]{2,4}\d{4}[A-Z]?$/.test(identity.code)) {
    problems.push(
      `module.code ${identity.code} is not an uppercase module code.`
    );
  }
  if (!isAcademicYear(identity.academicYear)) {
    problems.push(
      `offering.academic_year ${identity.academicYear} is not consecutive YYYY-YYYY.`
    );
  }
  if (identity.semester !== 1 && identity.semester !== 2) {
    problems.push(`offering.semester ${identity.semester} is not 1 or 2.`);
  }
  return problems;
}
function validateNonSemesterIdentity(identity, exceptions) {
  const problems = [];
  if (!/^[A-Z]+$/u.test(identity.code)) {
    problems.push(
      "A non-semester module.code must contain uppercase letters only."
    );
  }
  if (identity.academicYear !== "unknown") {
    problems.push('A non-semester offering.academic_year must be "unknown".');
  }
  const rules = /* @__PURE__ */ new Set();
  if (Array.isArray(exceptions)) {
    for (const exception of exceptions) {
      if (!isRecord(exception) || !nonEmptyString(exception.rule)) continue;
      if (Object.hasOwn(contractRuleEnforcement, exception.rule)) {
        rules.add(exception.rule);
      } else {
        problems.push(
          `Exception cites unknown Module rule ${JSON.stringify(exception.rule)}.`
        );
      }
    }
  }
  for (const rule of ["MF-ROOT-001", "MF-DEFINITION-001"]) {
    if (!rules.has(rule)) {
      problems.push(
        `A non-semester workspace requires an evidenced ${rule} exception.`
      );
    }
  }
  return problems;
}
function validateStructure(value) {
  if (!isRecord(value)) return ["structure must be a mapping."];
  const problems = [];
  const tutorials = value.tutorials;
  if (!isRecord(tutorials) || typeof tutorials.layout !== "string" || !["flat", "grouped"].includes(tutorials.layout)) {
    problems.push("structure.tutorials.layout must be flat or grouped.");
  } else if (tutorials.layout === "grouped") {
    if (!Array.isArray(tutorials.groups) || tutorials.groups.length === 0 || !tutorials.groups.every(isDirectoryName) || new Set(tutorials.groups).size !== tutorials.groups.length) {
      problems.push(
        "grouped structure.tutorials requires a non-empty list of unique directory names in groups."
      );
    }
    validateEvidenceList(tutorials, "structure.tutorials", problems);
  } else if ("groups" in tutorials) {
    problems.push("flat structure.tutorials must not declare groups.");
  }
  const assessments = value.assessments;
  if (!isRecord(assessments)) {
    problems.push("structure.assessments must be a mapping.");
  } else {
    for (const category of contextualAssessments) {
      validateEnabledDeclaration(
        assessments[category],
        `structure.assessments.${category}`,
        problems
      );
    }
  }
  for (const workspace of contextualWorkspaces) {
    validateEnabledDeclaration(
      value[workspace],
      `structure.${workspace}`,
      problems
    );
  }
  if (!Array.isArray(value.resource_categories)) {
    problems.push("structure.resource_categories must be a list.");
  } else {
    const names = [];
    for (const [index, category] of value.resource_categories.entries()) {
      if (!isRecord(category) || !isDirectoryName(category.name)) {
        problems.push(
          `structure.resource_categories[${index}] requires one directory name.`
        );
        continue;
      }
      if (category.name === "00 Unclassified") {
        problems.push(
          "structure.resource_categories must not redeclare 00 Unclassified."
        );
      }
      names.push(category.name);
      validateEvidenceList(
        category,
        `structure.resource_categories[${index}]`,
        problems
      );
    }
    if (new Set(names).size !== names.length) {
      problems.push("structure.resource_categories contains duplicate names.");
    }
  }
  return problems;
}
function validateEvidenceList(value, field, problems) {
  if (!Array.isArray(value.evidence) || value.evidence.length === 0 || !value.evidence.every(nonEmptyString)) {
    problems.push(`${field} requires a non-empty evidence reference list.`);
  }
}
function validateEvidence(value) {
  if (!isRecord(value)) return ["evidence must be a mapping."];
  const problems = [];
  for (const [name, item] of Object.entries(value)) {
    if (!isRecord(item) || !nonEmptyString(item.source) || !isDoDate(item.checked_at)) {
      problems.push(
        `evidence.${name} requires source and checked_at in YYYY-MM-DD form.`
      );
    }
  }
  return problems;
}
function validateExceptions(value) {
  if (!Array.isArray(value)) {
    return ["exceptions must be a list, including when empty."];
  }
  const problems = [];
  for (const [index, exception] of value.entries()) {
    if (!isRecord(exception) || !nonEmptyString(exception.rule) || !nonEmptyString(exception.reason) || !Array.isArray(exception.evidence) || exception.evidence.length === 0 || !exception.evidence.every(nonEmptyString)) {
      problems.push(
        `exceptions[${index}] requires rule, reason, and a non-empty evidence reference list.`
      );
    }
  }
  return problems;
}
function validateEnabledDeclaration(value, field, problems) {
  if (!isRecord(value) || ![true, false, "unknown"].includes(value.enabled)) {
    problems.push(`${field}.enabled must be true, false, or unknown.`);
  }
}

// src/conformance/markdown-control-helpers.ts
function validateHeadingSubsequence(source, expected) {
  const actual = source.split(/\r?\n/).flatMap((line) => line.startsWith("## ") ? [line.slice(3)] : []);
  const duplicates = [
    ...new Set(
      actual.filter((heading, index) => actual.indexOf(heading) !== index)
    )
  ];
  const expectedHeadings = new Set(expected);
  const anchors = actual.filter((heading) => expectedHeadings.has(heading));
  const problems = [];
  if (duplicates.length > 0) {
    problems.push(
      `Section headings must be unique; repeated ${JSON.stringify(duplicates)}.`
    );
  }
  if (anchors.length !== expected.length || anchors.some((heading, index) => heading !== expected[index])) {
    problems.push(
      `Required section headings appear as ${JSON.stringify(anchors)}; expected ordered anchors ${JSON.stringify(expected)}.`
    );
  }
  return problems;
}
function sectionBody(source, heading) {
  const match = new RegExp(
    `(?:^|\\n)## ${escapeRegex(heading)}\\r?\\n([\\s\\S]*?)(?=\\r?\\n## |$)`,
    "u"
  ).exec(source);
  return match?.[1] ?? "";
}
function firstDirectTableRows(source) {
  const lines = source.split(/\r?\n/);
  const firstNestedHeading = lines.findIndex((line) => /^#{3,6} /u.test(line));
  const directLines = firstNestedHeading === -1 ? lines : lines.slice(0, firstNestedHeading);
  const start = directLines.findIndex((line) => line.trim().startsWith("|"));
  if (start === -1) return [];
  const rows = [];
  for (const line of directLines.slice(start)) {
    if (!line.trim().startsWith("|")) break;
    rows.push(line);
  }
  return rows.map(splitTableRow);
}
function namedRowsForTable(rows) {
  return new Map(
    rows.slice(2).flatMap(
      (row) => row.length >= 2 ? [[row[0] ?? "", row[1] ?? ""]] : []
    )
  );
}
function splitTableRow(line) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}
function renderColumns(columns2) {
  return columns2 === void 0 ? "<missing>" : columns2.join(" | ");
}
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// src/contract/final-paper-identity.ts
var finalAssessmentDirectory = "30 Assessments/40 Finals";
var finalPrefix = `${finalAssessmentDirectory}/`;
var course = "[A-Z]{2,}[0-9]{3,}[A-Z]?";
var filename = new RegExp(
  `^((?:${course}_)+)Final_(\\d{4})(?:([-_])(\\d{4}))?(?:_([A-Za-z0-9_-]+))?_Questions\\.pdf$`,
  "u"
);
var historicCode = new RegExp(`^${course}$`, "iu");
var title = new RegExp(
  `^(${course}) (\\d{2}|\\d{4})(?:[/\u2013\u2014-](\\d{2}|\\d{4}))?(?: (.+))?$`,
  "iu"
);
var legacyTitle = new RegExp(
  `^AY(\\d{2}|\\d{4})[-/](\\d{2}|\\d{4}) (${course})$`,
  "iu"
);
function parseFinalQuestionsPath(path) {
  if (!path.startsWith(finalPrefix)) return void 0;
  const match = filename.exec(path.slice(finalPrefix.length));
  if (!match) return void 0;
  const [, codes = "", firstYear = "", separator, secondYear, suffix = ""] = match;
  const identifiers = codes.slice(0, -1).split("_");
  const qualifiers = suffix ? suffix.split("_") : [];
  const alias = qualifiers.at(-1);
  if (alias && historicCode.test(alias)) {
    identifiers.push(alias.toUpperCase());
    qualifiers.pop();
  }
  return {
    codes: identifiers,
    firstYear,
    secondYear,
    selfDescribing: separator === "-",
    qualifier: qualifiers.join(" ")
  };
}
function finalAcademicYears(paper, academicYear, semester) {
  const { firstYear, secondYear, selfDescribing } = paper;
  const edition = academicYear ?? (selfDescribing ? `${firstYear}-${secondYear}` : void 0);
  if (!edition || !isAcademicYear(edition)) return void 0;
  const startYear = edition.slice(0, 4);
  const endYear = edition.slice(5);
  if (secondYear ? firstYear !== startYear || secondYear !== endYear : firstYear !== startYear && firstYear !== endYear)
    return void 0;
  const qualified = /(?:^| )Semester 0?([12])(?:$| )/iu.exec(paper.qualifier);
  const term = qualified ? Number(qualified[1]) : semester;
  if (semester !== void 0 && semester !== term) return void 0;
  const year = term ? sittingYear({ academicYear: edition, semester: term }) : void 0;
  if (year && !secondYear && firstYear !== year) return void 0;
  return { startYear, endYear, year: secondYear ? year : firstYear };
}

// src/conformance/control-finding.ts
function controlFinding(ruleId, path, status, evidence, explanation) {
  return {
    ruleId,
    enforcement: enforcementForRule(ruleId),
    status,
    severity: status === "requires-decision" ? "decision" : status === "fail" ? "error" : "information",
    path,
    evidence,
    explanation,
    applicability: "Module control validation applies to every module folder."
  };
}
function failedControl(ruleId, path, problems) {
  return controlFinding(
    ruleId,
    path,
    "fail",
    problems.join(" "),
    "The control does not match the supported contract shape."
  );
}

// src/conformance/source-map.ts
var sourceMapPath = writtenControlPaths.sourceMap;
var requiredUnitKeys = [
  "topics",
  "lectures",
  "textbook",
  "tutorials"
];
var optionalPathKeys = [
  "supplementary_materials",
  "past_papers",
  "practice_tests",
  "historical_reference"
];
var allowedUnitKeys = [
  ...requiredUnitKeys,
  ...optionalPathKeys,
  "teaching_weeks"
];
function readSourceMap(source) {
  const invalid = (problems2) => ({
    kind: "invalid",
    finding: failedControl("MF-LEARNING-002", sourceMapPath, problems2)
  });
  if (source === void 0) {
    return invalid([`No readable control exists at ${sourceMapPath}.`]);
  }
  const parsed = readModuleRecord(source);
  if ("problems" in parsed) return invalid(parsed.problems);
  const value = parsed.value;
  if (!isRecord(value) || !Array.isArray(value.units))
    return invalid(["Source Map requires a units array, empty at seed."]);
  const names = /* @__PURE__ */ new Set();
  const problems = [
    ...undeclaredFields2(
      value,
      ["units", "exercise_sets", "finals"],
      "Source Map"
    ),
    ...value.units.flatMap((entry, index) => {
      if (!isRecord(entry) || Object.keys(entry).length !== 2 || typeof entry.unit !== "string" || !Object.hasOwn(entry, "source"))
        return [
          `Unit entry ${index + 1} requires a name and a Source Map unit.`
        ];
      const { unit, source: unitSource } = entry;
      if (names.has(unit))
        return [`Unit ${JSON.stringify(unit)} occurs more than once.`];
      names.add(unit);
      return unitProblems(unit, unitSource);
    }),
    ...exerciseSetProblems(value.exercise_sets, [...names]),
    ...finalEditionProblems(value.finals)
  ];
  if (problems.length > 0) return invalid(problems);
  const document = value;
  const { units, exercise_sets: exerciseSets = [] } = document;
  return {
    kind: "valid",
    units,
    exerciseSets,
    document,
    finding: controlFinding(
      "MF-LEARNING-002",
      sourceMapPath,
      "pass",
      `Source Map declares ${units.length} Lecture-unit${units.length === 1 ? "" : "s"}.`,
      "Every declared unit carries the four sequences the workspace reads it for."
    )
  };
}
function unitProblems(key, unit) {
  if (key.trim() === "") return ["A unit key is empty."];
  const unitName = `Unit ${JSON.stringify(key)}`;
  if (!isRecord(unit)) return [`${unitName} is not a mapping.`];
  return [
    ...undeclaredFields2(unit, allowedUnitKeys, unitName),
    ...requiredUnitKeys.flatMap((unitKey) => {
      const entries = unit[unitKey];
      if (!Array.isArray(entries)) {
        return [`${unitName} requires ${unitKey} as a sequence.`];
      }
      return entries.flatMap((entry, index) => {
        if (unitKey === "tutorials") {
          return tutorialProblems(
            entry,
            `${unitName} tutorials entry ${index + 1}`
          );
        }
        if (!nonEmptyString(entry)) {
          return [`${unitName} has an empty ${unitKey} entry.`];
        }
        return unitKey !== "topics" && !isModuleRelative(entry) ? [
          `${unitName} lists ${unitKey} entry ${JSON.stringify(entry)}, which is not module-relative.`
        ] : [];
      });
    }),
    ...optionalPathKeys.flatMap(
      (pathKey) => unit[pathKey] === void 0 ? [] : pathSequenceProblems(unit[pathKey], `${unitName} ${pathKey}`)
    ),
    ...teachingWeekProblems(unit.teaching_weeks, unitName)
  ];
}
function pathSequenceProblems(value, name) {
  if (!Array.isArray(value)) return [`${name} must be a sequence.`];
  return value.flatMap(
    (entry) => nonEmptyString(entry) && isModuleRelative(entry) ? [] : [`${name} entries must be non-empty module-relative paths.`]
  );
}
function teachingWeekProblems(value, unitName) {
  if (value === void 0) return [];
  if (!Array.isArray(value) || value.length === 0 || value.some((week) => !Number.isInteger(week) || Number(week) < 1) || new Set(value).size !== value.length) {
    return [
      `${unitName} teaching_weeks must be a non-empty sequence of unique positive integers.`
    ];
  }
  return [];
}
function tutorialProblems(entry, name, extraFields = []) {
  if (nonEmptyString(entry)) {
    return isModuleRelative(entry) ? [] : [`${name} ${JSON.stringify(entry)} is not module-relative.`];
  }
  if (!isRecord(entry))
    return [`${name} is neither a path nor a tutorial block.`];
  const problems = undeclaredFields2(
    entry,
    ["block", "exercises", "sources", ...extraFields],
    name
  );
  if (!nonEmptyString(entry.block))
    problems.push(`${name} requires a non-empty block.`);
  if (!nonEmptyString(entry.exercises)) {
    problems.push(`${name} requires a non-empty exercises locator.`);
  }
  if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
    problems.push(`${name} requires a non-empty sources sequence.`);
  } else {
    for (const [index, source] of entry.sources.entries()) {
      problems.push(
        ...tutorialSourceProblems(source, `${name} source ${index + 1}`)
      );
    }
  }
  return problems;
}
function exerciseSetProblems(value, units) {
  if (value === void 0) return [];
  if (!Array.isArray(value)) return ["exercise_sets must be a sequence."];
  const names = /* @__PURE__ */ new Set();
  return value.flatMap((entry, index) => {
    const name = `Exercise set ${index + 1}`;
    const problems = tutorialProblems(entry, name, ["units"]);
    if (!isRecord(entry)) return [...problems, `${name} must be a mapping.`];
    if (!nonEmptyStringList(entry.units))
      problems.push(`${name} requires non-empty units.`);
    else {
      const scope = entry.units;
      if (new Set(scope).size !== scope.length || scope.some((unit) => !units.includes(unit)))
        problems.push(
          `${name} units must be unique existing Lecture-unit keys.`
        );
    }
    if (Array.isArray(entry.sources)) {
      for (const source of entry.sources) {
        if (isRecord(source) && typeof source.file === "string" && !isCanonicalModuleRelative(source.file))
          problems.push(
            `${name} sources require canonical module-relative paths.`
          );
      }
    }
    if (typeof entry.block === "string") {
      if ([".", "..", "records"].includes(entry.block) || /[\\/]/u.test(entry.block) || [...entry.block].some((character) => character.charCodeAt(0) < 32))
        problems.push(`${name} block must be a safe workspace folder name.`);
      if (names.has(entry.block))
        problems.push(`${name} block must be unique.`);
      names.add(entry.block);
    }
    return problems;
  });
}
function finalEditionProblems(value) {
  if (value === void 0) return [];
  if (!Array.isArray(value)) return ["finals must be a sequence."];
  const entries = /* @__PURE__ */ new Map();
  return value.flatMap((entry, index) => {
    const label = `Final edition ${index + 1}`;
    if (!isRecord(entry)) return [`${label} must be a mapping.`];
    const problems = undeclaredFields2(
      entry,
      ["questions", "academic_year", "semester"],
      label
    );
    const { questions, academic_year: edition, semester } = entry;
    if (semester !== void 0 && semester !== 1 && semester !== 2)
      return [...problems, `${label} Semester must be 1 or 2.`];
    const paper = typeof questions === "string" ? parseFinalQuestionsPath(questions) : void 0;
    if (!paper || typeof questions !== "string")
      return [
        ...problems,
        `${label} requires an exact flat final questions path.`
      ];
    if (typeof edition !== "string" || !finalAcademicYears(paper, edition, semester))
      return [
        ...problems,
        `${label} academic_year must be consecutive YYYY-YYYY and agree with the file year and any stated semester.`
      ];
    const prior = entries.get(questions);
    if (prior !== void 0)
      problems.push(
        `${prior === edition ? "Duplicate" : "Conflicting"} final edition for ${JSON.stringify(questions)}.`
      );
    entries.set(questions, edition);
    return problems;
  });
}
function tutorialSourceProblems(source, name) {
  if (!isRecord(source)) return [`${name} is not a mapping.`];
  const problems = undeclaredFields2(
    source,
    ["file", "locator", "role", "missing"],
    name
  );
  if (!nonEmptyString(source.file) || !isModuleRelative(source.file)) {
    problems.push(`${name} file must be a non-empty module-relative path.`);
  }
  if (!nonEmptyString(source.locator))
    problems.push(`${name} requires a non-empty locator.`);
  if (!nonEmptyString(source.role))
    problems.push(`${name} requires a non-empty role.`);
  if (source.missing !== void 0 && !nonEmptyStringList(source.missing)) {
    problems.push(
      `${name} missing must be a non-empty sequence of non-empty descriptions.`
    );
  }
  return problems;
}
function undeclaredFields2(value, allowed, name) {
  return Object.keys(value).filter((field) => !allowed.includes(field)).map((field) => `${name} has unknown field ${JSON.stringify(field)}.`);
}
function nonEmptyStringList(value) {
  return Array.isArray(value) && value.length > 0 && value.every(nonEmptyString);
}
function isModuleRelative(path) {
  return !path.startsWith("/") && !path.split("/").includes("..");
}
function isCanonicalModuleRelative(path) {
  return isModuleRelative(path) && !path.includes("\\") && !path.split("/").some((part) => part === "." || part === "");
}

// src/conformance/validate-definition.ts
var definitionPath = writtenControlPaths.definition;
var supportedContractVersion = 10;
function isCompatibleContractVersion(version, requestedVersion = supportedContractVersion) {
  return version === requestedVersion;
}
function validateDefinition(source, expectedCode, expectedSemester, expectedContractVersion = supportedContractVersion) {
  return validateDefinitionRecord(
    source,
    expectedContractVersion,
    readDefinitionIdentity,
    (identity) => validateSelectedIdentity(identity, expectedCode, expectedSemester)
  );
}
function validateDefinitionRecord(source, expectedContractVersion, readIdentity2, validateSelection) {
  if (source === void 0) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, [
          `No readable control exists at ${definitionPath}.`
        ])
      ]
    };
  }
  const parsed = parseDefinitionSource(source);
  if (parsed.errors.length > 0) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, parsed.errors)
      ]
    };
  }
  const value = parsed.value;
  if (!isRecord(value)) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, [
          "The JSON root is not an object."
        ])
      ]
    };
  }
  const findings = [];
  const versionProblems = validateVersions(value, expectedContractVersion);
  findings.push(
    versionProblems.length === 0 ? controlFinding(
      "MF-DEFINITION-001",
      definitionPath,
      "pass",
      `schema_version is 3 and contract_version is the requested version ${expectedContractVersion}.`,
      "The Definition uses supported schema and contract versions."
    ) : failedControl("MF-DEFINITION-001", definitionPath, versionProblems)
  );
  if (versionProblems.length > 0) {
    return { findings };
  }
  const identity = readIdentity2(value);
  const shapeProblems = validateDefinitionShape(value, identity);
  findings.push(
    shapeProblems.length === 0 ? controlFinding(
      "MF-DEFINITION-001",
      definitionPath,
      "pass",
      "Identity, offering, structure, evidence, and exceptions match schema version 3.",
      "The Definition contains the required machine-readable fields."
    ) : failedControl("MF-DEFINITION-001", definitionPath, shapeProblems)
  );
  if (identity !== void 0 && validateSelection !== void 0) {
    findings.push(validateSelection(identity));
  }
  const evidenceProblems = validateContextEvidence(value);
  findings.push(
    evidenceProblems.length === 0 ? controlFinding(
      "MF-DEFINITION-002",
      definitionPath,
      "pass",
      "Every enabled contextual category cites declared evidence; no structure is ambiguous.",
      "Context-derived structure has sufficient evidence."
    ) : controlFinding(
      "MF-DEFINITION-002",
      definitionPath,
      "requires-decision",
      evidenceProblems.join(" "),
      "Context-derived structure cannot be selected from this evidence."
    )
  );
  return {
    findings,
    ...identity === void 0 ? {} : { definition: identity }
  };
}
function validateSelectedIdentity(identity, expectedCode, expectedSemester) {
  const expectedTerm = semesterNumber(expectedSemester);
  const contradictions = [
    ...identity.code === expectedCode ? [] : [
      `module.code is ${identity.code}; selected module is ${expectedCode}.`
    ],
    ...expectedTerm === void 0 || identity.semester === expectedTerm ? [] : [
      `offering.semester is ${identity.semester}; selected semester ${expectedSemester} denotes semester ${expectedTerm}.`
    ]
  ];
  return contradictions.length === 0 ? controlFinding(
    "MF-DEFINITION-001",
    definitionPath,
    "pass",
    `Definition identifies ${identity.code}, ${identity.academicYear} semester ${identity.semester}.`,
    "Definition identity and offering agree with the selected module."
  ) : controlFinding(
    "MF-DEFINITION-001",
    definitionPath,
    "requires-decision",
    contradictions.join(" "),
    "Selected-folder and Definition evidence contradict each other."
  );
}
function validateVersions(value, expectedContractVersion) {
  const problems = [];
  if (value.schema_version !== 3) {
    problems.push(
      `Unsupported schema_version ${renderValue(value.schema_version)}; supported version is 3.`
    );
  }
  if (!isCompatibleContractVersion(
    value.contract_version,
    expectedContractVersion
  )) {
    problems.push(
      typeof value.contract_version === "number" && value.contract_version < expectedContractVersion ? `contract_version ${value.contract_version} requires upgrade to requested version ${expectedContractVersion}.` : `Unsupported contract_version ${renderValue(value.contract_version)}; requested version is ${expectedContractVersion}.`
    );
  }
  return problems;
}
function parseDefinitionSource(source) {
  const parsed = readModuleRecord(source);
  return "problems" in parsed ? { value: void 0, errors: parsed.problems } : { value: parsed.value, errors: [] };
}
function validateContextEvidence(value) {
  const evidence = isRecord(value.evidence) ? value.evidence : {};
  const problems = [];
  const structure = isRecord(value.structure) ? value.structure : {};
  const tutorials = isRecord(structure.tutorials) ? structure.tutorials : void 0;
  if (tutorials?.layout === "grouped") {
    validateReferenceList(tutorials, "structure.tutorials", evidence, problems);
  }
  const assessments = isRecord(structure.assessments) ? structure.assessments : {};
  for (const category of contextualAssessments) {
    validateEvidenceReferences(
      assessments[category],
      `structure.assessments.${category}`,
      evidence,
      problems
    );
  }
  for (const workspace of contextualWorkspaces) {
    validateEvidenceReferences(
      structure[workspace],
      `structure.${workspace}`,
      evidence,
      problems
    );
  }
  if (Array.isArray(structure.resource_categories)) {
    for (const [index, category] of structure.resource_categories.entries()) {
      validateReferenceList(
        category,
        `structure.resource_categories[${index}]`,
        evidence,
        problems
      );
    }
  }
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      validateReferenceList(
        exception,
        `exceptions[${index}]`,
        evidence,
        problems
      );
    }
  }
  return problems;
}
function validateEvidenceReferences(declaration, field, evidence, problems) {
  if (!isRecord(declaration)) return;
  if (declaration.enabled === "unknown") {
    problems.push(`${field}.enabled is unknown.`);
    return;
  }
  if (declaration.enabled === true) {
    validateReferenceList(declaration, field, evidence, problems);
  }
}
function validateReferenceList(declaration, field, evidence, problems) {
  if (!isRecord(declaration) || !Array.isArray(declaration.evidence) || declaration.evidence.length === 0) {
    problems.push(`${field} has no evidence references.`);
    return;
  }
  for (const reference of declaration.evidence) {
    if (!nonEmptyString(reference) || !Object.hasOwn(evidence, reference) || !isRecord(evidence[reference])) {
      problems.push(
        `${field} cites undeclared evidence ${renderValue(reference)}.`
      );
    }
  }
}
function semesterNumber(semester) {
  const match = /S([12])$/.exec(semester);
  return match === null ? void 0 : Number(match[1]);
}
function renderValue(value) {
  return value === void 0 ? "<missing>" : JSON.stringify(value);
}

// src/conformance/validate-profile.ts
var profilePath = writtenControlPaths.profile;
var profileSections = [
  "Offering",
  "Scope",
  "Teaching Structure",
  "Assessment Structure",
  "Source Authority",
  "Workspaces",
  "Known Gaps"
];
var fixedProfileTables = /* @__PURE__ */ new Map([
  ["Offering", ["Field", "Value", "Evidence"]],
  ["Workspaces", ["Workspace", "Purpose", "Pointer"]],
  ["Known Gaps", ["Gap", "Consequence", "Next evidence"]]
]);
function validateProfile(source, definition) {
  if (source === void 0) {
    return [
      failedControl("MF-PROFILE-001", profilePath, [
        `No readable control exists at ${profilePath}.`
      ])
    ];
  }
  const problems = validateProfileShape(source);
  const findings = [
    problems.length === 0 ? controlFinding(
      "MF-PROFILE-001",
      profilePath,
      "pass",
      "Profile title, headings, and required tables match the current contract version.",
      "The Profile has the locked structure and allows prose in its prose sections."
    ) : failedControl("MF-PROFILE-001", profilePath, problems),
    validateProfileEvidence(source)
  ];
  if (definition !== void 0 && problems.length === 0) {
    findings.push(validateProfileAgreement(source, definition));
  }
  return findings;
}
function validateProfileEvidence(source) {
  const problems = [
    ...evidenceTableProblems(source),
    ...explicitUnknownProblems(source)
  ];
  return problems.length === 0 ? controlFinding(
    "MF-PROFILE-002",
    profilePath,
    "pass",
    "Profile facts cite evidence and unsupported details use explicit unknowns.",
    "Human-facing claims remain evidence-bearing without invented certainty."
  ) : controlFinding(
    "MF-PROFILE-002",
    profilePath,
    "requires-decision",
    problems.join(" "),
    "Profile claims need evidence or an explicit unknown before they can be trusted."
  );
}
function evidenceTableProblems(source) {
  return ["Offering", "Assessment Structure", "Source Authority"].flatMap(
    (section) => {
      const rows = firstDirectTableRows(sectionBody(source, section));
      const header = rows[0] ?? [];
      const provenanceIndex = header.findIndex(
        (column) => section === "Source Authority" ? column === "Evidence" || column === "Checked" : column === "Evidence"
      );
      if (provenanceIndex === -1) return [];
      return rows.slice(2).filter((row) => row.length === header.length).flatMap((row) => {
        const subject = row[0] === "" || row[0] === void 0 ? "row" : row[0];
        const evidence = row[provenanceIndex]?.trim() ?? "";
        if (evidence === "") {
          return [`${section} ${JSON.stringify(subject)} has no evidence.`];
        }
        return [];
      });
    }
  );
}
function explicitUnknownProblems(source) {
  const ambiguous = /^(?:n\/?a|tbc|tbd|\?)$/iu;
  return [
    ...fixedProfileTables.keys(),
    "Assessment Structure",
    "Source Authority"
  ].flatMap(
    (section) => firstDirectTableRows(sectionBody(source, section)).slice(2).flatMap(
      (row, rowIndex) => row.flatMap(
        (cell, columnIndex) => cell.trim() === "" || ambiguous.test(cell.trim()) ? [
          `${section} row ${rowIndex + 1}, column ${columnIndex + 1} uses ${JSON.stringify(cell)}; write unknown explicitly.`
        ] : []
      )
    )
  );
}
function validateProfileShape(source) {
  const problems = validateHeadingSubsequence(source, profileSections);
  const title2 = source.split(/\r?\n/, 1)[0] ?? "";
  if (!/^# [A-Z]{2,4}\d{4}[A-Z]? — \S.+$/u.test(title2)) {
    problems.push(
      `Profile title is ${JSON.stringify(title2)}; expected # MODULE_CODE \u2014 Module Title.`
    );
  }
  for (const [section, columns2] of fixedProfileTables) {
    validateFixedTable(
      sectionBody(source, section),
      section,
      columns2,
      problems
    );
  }
  validateAssessmentTable(
    sectionBody(source, "Assessment Structure"),
    problems
  );
  validateSourceAuthorityTable(
    sectionBody(source, "Source Authority"),
    problems
  );
  for (const section of ["Scope", "Teaching Structure"]) {
    if (sectionBody(source, section).trim() === "") {
      problems.push(`${section} has no prose or bullets.`);
    }
  }
  return problems;
}
function validateFixedTable(body, section, columns2, problems) {
  const rows = firstDirectTableRows(body);
  const header = rows[0];
  if (header === void 0 || header.length !== columns2.length || header.some((column, index) => column !== columns2[index])) {
    problems.push(
      `${section} table columns are ${renderColumns(header)}; expected ${columns2.join(" | ")}.`
    );
  }
  validateFullWidthRows(rows, section, problems, columns2.length);
}
function validateAssessmentTable(body, problems) {
  const rows = firstDirectTableRows(body);
  const header = rows[0] ?? [];
  const timing = header.filter(
    (column) => /^Timing(?:\b| and )/iu.test(column)
  );
  const required = ["Component", "Weight", "Evidence"];
  if (required.some((column) => !header.includes(column)) || header[0] !== "Component" || header[1] !== "Weight" || timing.length !== 1 || header.some((column) => column === "") || new Set(header).size !== header.length || header.at(-1) !== "Evidence") {
    problems.push(
      `Assessment Structure table columns are ${renderColumns(rows[0])}; require unique Component, Weight, one Timing column, optional detail columns, and final Evidence.`
    );
  }
  validateFullWidthRows(rows, "Assessment Structure", problems);
}
function validateSourceAuthorityTable(body, problems) {
  const rows = firstDirectTableRows(body);
  const header = rows[0] ?? [];
  const required = ["Rank", "Source", "Role", "Governs"];
  const provenance = header.at(-1);
  if (header.slice(0, 4).some((column, index) => column !== required[index]) || !["Evidence", "Checked"].includes(provenance ?? "") || header.length !== 5) {
    problems.push(
      `Source Authority table columns are ${renderColumns(rows[0])}; expected Rank | Source | Role | Governs | Evidence or Checked.`
    );
  }
  validateFullWidthRows(rows, "Source Authority", problems);
}
function validateFullWidthRows(rows, section, problems, width = rows[0]?.length ?? 0) {
  if (rows.length < 3 || width === 0 || rows[1]?.length !== width || !rows[1].every((cell) => /^:?-{3,}:?$/u.test(cell)) || rows.slice(2).some((row) => row.length !== width)) {
    problems.push(
      `${section} table requires a full-width separator and full-width data rows.`
    );
  }
}
function validateProfileAgreement(source, definition) {
  const expectedHeading = `# ${definition.code} \u2014 ${definition.title}`;
  const actualHeading = source.split(/\r?\n/, 1)[0];
  const offering = namedRowsForTable(
    firstDirectTableRows(sectionBody(source, "Offering"))
  );
  const contradictions = [
    ...actualHeading === expectedHeading ? [] : [
      `Profile heading is ${JSON.stringify(actualHeading)}; Definition requires ${JSON.stringify(expectedHeading)}.`
    ],
    ...sameAcademicYear(offering.get("Academic year"), definition.academicYear) ? [] : [
      `Profile Academic year is ${JSON.stringify(offering.get("Academic year"))}; Definition says ${definition.academicYear}.`
    ],
    ...offering.get("Semester") === String(definition.semester) ? [] : [
      `Profile Semester is ${JSON.stringify(offering.get("Semester"))}; Definition says ${definition.semester}.`
    ]
  ];
  return contradictions.length === 0 ? controlFinding(
    "MF-PROFILE-003",
    profilePath,
    "pass",
    "Profile identity and Offering values agree with the Definition.",
    "Human-facing and machine-readable controls agree."
  ) : controlFinding(
    "MF-PROFILE-003",
    profilePath,
    "requires-decision",
    contradictions.join(" "),
    "Profile and Definition evidence contradict each other."
  );
}
function sameAcademicYear(actual, expected) {
  const normalize = (value) => value?.replace(/[–—]/gu, "-");
  return normalize(actual) === normalize(expected);
}

// src/cheatsheet/prepare.ts
var sourceExtensions = /* @__PURE__ */ new Set([
  ".csv",
  ".doc",
  ".docx",
  ".gdoc",
  ".gslides",
  ".heic",
  ".html",
  ".ipynb",
  ".jpeg",
  ".jpg",
  ".key",
  ".md",
  ".odp",
  ".odt",
  ".pdf",
  ".png",
  ".ppt",
  ".pptx",
  ".tex",
  ".txt",
  ".url",
  ".webloc",
  ".xlsx",
  ".zip"
]);
async function inventorySources(moduleRoot, mapped) {
  const root = await realpath4(moduleRoot);
  const unmappedFiles = [];
  const gaps = [];
  async function visit(relativePath) {
    const path = join7(root, relativePath);
    try {
      if (!(await lstat2(path)).isDirectory()) {
        gaps.push(relativePath);
        return;
      }
      for await (const entry of await opendir(path)) {
        if (entry.name.startsWith(".")) continue;
        const relative5 = posix.join(relativePath, entry.name);
        if (relative5 === "70 Learning/templates") continue;
        if (entry.isDirectory()) await visit(relative5);
        else if (entry.isSymbolicLink()) gaps.push(relative5);
        else if (entry.isFile() && !mapped.has(relative5) && sourceExtensions.has(extname(entry.name).toLowerCase())) {
          unmappedFiles.push(relative5);
        }
      }
    } catch {
      gaps.push(relativePath || ".");
    }
  }
  await visit("");
  return { unmappedFiles: unmappedFiles.sort(), gaps: gaps.sort() };
}
async function prepareCheatsheet(input) {
  const requested = input.assessment.trim().toLowerCase();
  if (requested === "") throw new Error("An assessment name is required.");
  const readControl = async (path) => ({
    path,
    ...await readCheatsheetModuleText(input.moduleRoot, path)
  });
  const [profileControl, definitionControl, sourceMapControl] = await Promise.all([
    readControl(moduleControlPaths.profile),
    readControl(moduleControlPaths.definition),
    readControl(moduleControlPaths.sourceMap)
  ]);
  const controls = [profileControl, definitionControl, sourceMapControl];
  const profile = profileControl.text;
  const definition = readModuleRecord(definitionControl.text);
  if ("problems" in definition)
    throw new Error(
      `Invalid Module Definition. ${definition.problems.join(" ")}`
    );
  const identity = isRecord(definition.value) ? readDefinitionIdentity(definition.value) : void 0;
  if (identity?.code !== input.moduleCode)
    throw new Error("Requested module disagrees with Definition identity.");
  const definitionValidation = validateDefinition(
    definitionControl.text,
    input.moduleCode,
    `S${identity.semester}`
  );
  const controlFindings = [
    ...definitionValidation.findings,
    ...validateProfile(profile, identity)
  ];
  const map = readSourceMap(sourceMapControl.text);
  if (map.kind === "invalid") throw new Error(map.finding.evidence);
  const unitTopics = new Map(
    map.units.map(({ unit, source }) => [unit, source.topics])
  );
  const candidates = [
    ...map.units.flatMap(declaredCandidates),
    ...map.exerciseSets.flatMap(({ sources, ...exerciseSet }) => {
      const topics = [
        ...new Set(
          exerciseSet.units.flatMap((unit) => unitTopics.get(unit) ?? [])
        )
      ];
      return sources.map(
        ({ file: file2, locator, role, missing }) => ({
          exerciseSet,
          topics,
          path: file2,
          locator,
          role,
          missing: [...missing ?? []],
          availability: "unavailable"
        })
      );
    })
  ];
  const observed = await observeSources(
    input.moduleRoot,
    candidates,
    Object.values(moduleControlPaths)
  );
  for (const { path, sha256: sha2562 } of controls) {
    if ((await readControl(path)).sha256 !== sha2562)
      throw new Error(`Control changed during preparation: ${path}.`);
  }
  const rows = firstDirectTableRows(
    sectionBody(profile, "Assessment Structure")
  );
  const header = rows[0] ?? [];
  const component = header.indexOf("Component");
  const componentName = (row) => (row[component] ?? "").trim().toLowerCase();
  const exactMatches = rows.slice(2).filter((row) => componentName(row) === requested);
  const assessments = (exactMatches.length > 0 ? exactMatches : rows.slice(2).filter((row) => componentName(row).includes(requested))).map(
    (row) => Object.fromEntries(header.map((key, index) => [key, row[index] ?? ""]))
  );
  const unknownAssessmentFields = new Set(
    assessments.flatMap(
      (row) => Object.entries(row).filter(
        ([field, cell]) => /\bunknown\b/iu.test(cell) && !(field === "Weight" && /^unknown$/iu.test(cell.trim()))
      ).map(([field]) => field)
    )
  );
  const unresolved = [
    ...controlFindings.filter(({ status }) => status !== "pass" && status !== "not-applicable").map(({ ruleId, evidence }) => `${ruleId}: ${evidence}`),
    ...assessments.length === 1 ? [] : [
      `Assessment request matches ${assessments.length} Profile rows; select the assessment.`
    ],
    ...unknownAssessmentFields.size > 0 ? [
      `Assessment has unknown facts in ${[...unknownAssessmentFields].join(", ")}; resolve those affecting scope or exam constraints.`
    ] : [],
    ...observed.unresolved
  ];
  return {
    status: unresolved.length > 0 ? "needs-choice" : "context-discovered",
    unresolved,
    advisories: [
      ...assessments.some(
        ({ Weight }) => /^unknown$/iu.test(Weight?.trim() ?? "")
      ) ? ["Assessment Weight is unknown."] : [],
      ...observed.advisories
    ],
    module: identity,
    ...definitionValidation.findings.every(({ status }) => status === "pass") ? { offeringYear: sittingYear(identity) } : {},
    assessmentRequest: input.assessment,
    assessments,
    controlFindings,
    controls: controls.map(({ path, sha256: sha2562 }) => ({
      path,
      sha256: sha2562
    })),
    context: {
      scope: sectionBody(profile, "Scope"),
      sourceAuthority: sectionBody(profile, "Source Authority"),
      knownGaps: sectionBody(profile, "Known Gaps")
    },
    candidates,
    inventory: observed.inventory,
    limits: [...preparationLimits]
  };
}
var preparationLimits = [
  "Mapped file digests prove local availability. Additional inventory paths carry no established scope, authority, pairing, or upstream completeness.",
  "Apply the pinned procedure's solution-access rules to all candidates and inventory paths.",
  "Read cited assessment evidence to establish page, font, permitted-content and exam constraints; mathematical and visual review remain semantic work."
];
async function observeSources(moduleRoot, candidates, controlPaths) {
  const digests = /* @__PURE__ */ new Map();
  const nonHistoricalPaths = new Set(
    candidates.filter(({ historicalReference }) => !historicalReference).map(({ path }) => path)
  );
  const unavailable = /* @__PURE__ */ new Set();
  const historicalGaps = /* @__PURE__ */ new Set();
  for (const candidate of candidates) {
    try {
      let digest2 = digests.get(candidate.path);
      if (digest2 === void 0) {
        const hash = createHash2("sha256");
        const path = await resolveModuleFile(moduleRoot, candidate.path);
        for await (const chunk of createReadStream(path)) hash.update(chunk);
        digest2 = hash.digest("hex");
        digests.set(candidate.path, digest2);
      }
      candidate.sha256 = digest2;
      candidate.availability = "observed";
    } catch (error) {
      candidate.reason = error instanceof Error ? error.message : String(error);
      if (candidate.historicalReference && !nonHistoricalPaths.has(candidate.path) && error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "EACCES" || error.code === "EPERM")) {
        historicalGaps.add(candidate.path);
      } else {
        unavailable.add(candidate.path);
      }
    }
  }
  const inventory = await inventorySources(
    moduleRoot,
    /* @__PURE__ */ new Set([...candidates.map(({ path }) => path), ...controlPaths])
  );
  const unresolved = [
    ...candidates.length === 0 ? ["Source Map has no candidate sources."] : [],
    ...[...unavailable].map(
      (path) => `Mapped source unavailable: ${path}. Resolve if required for the assessment.`
    ),
    ...unavailable.size === 0 && historicalGaps.size > 0 && digests.size === 0 ? ["Source Map has no readable candidate sources."] : []
  ];
  const advisories = [...historicalGaps].map(
    (path) => `Historical reference unavailable: ${path}.`
  );
  return { inventory, unresolved, advisories };
}
function declaredCandidates({
  unit,
  source
}) {
  const candidate = {
    unit,
    topics: [...source.topics],
    availability: "unavailable"
  };
  return Object.keys(source).flatMap((role) => {
    switch (role) {
      case "lectures":
      case "textbook":
      case "supplementary_materials":
      case "past_papers":
      case "practice_tests":
      case "historical_reference":
        return (source[role] ?? []).map((path) => ({
          ...candidate,
          path,
          locator: "whole file",
          role,
          missing: [],
          ...role === "historical_reference" ? { historicalReference: true } : {}
        }));
      case "tutorials":
        return source.tutorials.flatMap(
          (tutorial) => typeof tutorial === "string" ? [
            {
              ...candidate,
              path: tutorial,
              locator: "whole file",
              role,
              missing: []
            }
          ] : tutorial.sources.map((entry) => ({
            ...candidate,
            path: entry.file,
            locator: entry.locator,
            role: entry.role,
            missing: [...entry.missing ?? []]
          }))
        );
      default:
        return [];
    }
  });
}

// src/cheatsheet/references.ts
var prefixes = {
  "notes-example": "Eg.",
  exercise: "Ex.",
  definition: "Def.",
  theorem: "Thm.",
  proposition: "Prop.",
  lemma: "Lem.",
  corollary: "Cor.",
  remark: "Rem."
};
function isNumberedKind(value) {
  return typeof value === "string" && Object.hasOwn(prefixes, value);
}
function parseCheatsheetReferences(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("References must be a mapping of explicit identities.");
  const references2 = /* @__PURE__ */ Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/u.test(key) || typeof item !== "object" || item === null || !("kind" in item) || !("id" in item) || typeof item.id !== "string")
      throw new Error(`Invalid structured reference ${key}.`);
    if (item.kind === "named-result") {
      if (!("display" in item) || typeof item.display !== "string")
        throw new Error(`Named reference ${key} requires explicit display.`);
      references2[key] = { kind: item.kind, id: item.id, display: item.display };
    } else if (isNumberedKind(item.kind)) {
      const display = "display" in item ? item.display : void 0;
      if (display !== void 0 && typeof display !== "string")
        throw new Error(`Reference ${key} display must be plain text.`);
      references2[key] = {
        kind: item.kind,
        id: item.id,
        ...display === void 0 ? {} : { display }
      };
    } else
      throw new Error(`Reference ${key} requires an explicit source kind.`);
    renderCheatsheetReference(references2[key]);
  }
  return references2;
}
function text(value) {
  if (!value.trim() || /[\\{}$%#&_^~\r\n]/u.test(value))
    throw new Error(
      "Reference display must be plain nonempty text without TeX control characters."
    );
  return value;
}
function renderCheatsheetReference(reference) {
  if (reference.kind === "named-result") {
    if (!/^[a-z][a-z0-9-]*$/u.test(reference.id))
      throw new Error("Named reference id must be a stable identity.");
    return `\\ConceptRef{${text(reference.display)}}`;
  }
  if (!/^\d+(?:\.\d+)*[A-Za-z]?(?:\([a-z0-9]+\))*(?:(?:--|–)\d+(?:\.\d+)*[A-Za-z]?(?:\([a-z0-9]+\))*)?$/u.test(
    reference.id
  ))
    throw new Error(
      "Numbered reference requires an unambiguous complete id, range and suffix."
    );
  return `\\ConceptRef{${text(reference.display ?? prefixes[reference.kind])}~${reference.id}}`;
}
var identityArguments = {
  label: 1,
  ref: 1,
  eqref: 1,
  SourceRef: 1,
  SourceItemRef: 3,
  SheetPageRef: 1,
  SheetMapItem: 1,
  ConceptRef: 1,
  Statement: 2,
  FormalStatement: 4,
  Example: 1,
  Question: 2,
  QuestionPart: 3,
  Topic: 1,
  Worked: 2,
  CE: 2,
  hypertarget: 1,
  hyperlink: 1
};
function formatCheatsheetReferences(input) {
  const mathematics = new Map(
    extractCheatsheetMathematics(input.source).map((span) => [
      span.start,
      span
    ])
  );
  let source = "";
  let formatted = 0;
  for (let index = 0; index < input.source.length; ) {
    const math = mathematics.get(index);
    if (math !== void 0) {
      source += math.text;
      index = math.end;
      continue;
    }
    if (input.source[index] === "%" && !texEscaped(input.source, index)) {
      const newline = input.source.indexOf("\n", index);
      const end2 = newline < 0 ? input.source.length : newline + 1;
      source += input.source.slice(index, end2);
      index = end2;
      continue;
    }
    const match = /^\\([A-Za-z]+)\*?/u.exec(input.source.slice(index));
    const command2 = match?.[1];
    if (match === null || command2 === void 0 || texEscaped(input.source, index)) {
      source += input.source[index];
      index++;
      continue;
    }
    let end = index + match[0].length;
    if (command2 === "verb") {
      const delimiter2 = input.source[end];
      if (delimiter2 !== void 0 && !/\s/u.test(delimiter2)) {
        const closing = input.source.indexOf(delimiter2, end + 1);
        if (closing < 0)
          throw new Error("Unclosed verbatim reference context.");
        source += input.source.slice(index, closing + 1);
        index = closing + 1;
        continue;
      }
    }
    if ([
      "newcommand",
      "renewcommand",
      "providecommand",
      "DeclareMathOperator",
      "def",
      "gdef",
      "edef",
      "xdef"
    ].includes(command2)) {
      while (end < input.source.length && input.source[end] !== "{") end++;
      if (end < input.source.length) {
        end = texGroupEnd(input.source, end);
        if ([
          "newcommand",
          "renewcommand",
          "providecommand",
          "DeclareMathOperator"
        ].includes(command2)) {
          while (end < input.source.length && /\s/u.test(input.source[end] ?? ""))
            end++;
          while (input.source[end] === "[") {
            const closing = input.source.indexOf("]", end + 1);
            if (closing < 0)
              throw new Error("Unclosed macro argument specification.");
            end = closing + 1;
            while (end < input.source.length && /\s/u.test(input.source[end] ?? ""))
              end++;
          }
          if (input.source[end] === "{") end = texGroupEnd(input.source, end);
        }
        source += input.source.slice(index, end);
        index = end;
        continue;
      }
    }
    if (command2 === "begin") {
      end = texArgumentStart(input.source, end);
      const environment = /^\{(verbatim\*?|lstlisting|minted)\}/u.exec(
        input.source.slice(end)
      )?.[1];
      if (environment !== void 0) {
        const closing = input.source.indexOf(`\\end{${environment}}`, end);
        if (closing < 0)
          throw new Error("Unclosed verbatim reference environment.");
        end = closing + environment.length + 6;
        source += input.source.slice(index, end);
        index = end;
        continue;
      }
    }
    if (command2 === "SheetRef") {
      end = texArgumentStart(input.source, end);
      const groupEnd = texGroupEnd(input.source, end);
      const key = input.source.slice(end + 1, groupEnd - 1);
      const reference = Object.hasOwn(input.references, key) ? input.references[key] : void 0;
      if (reference === void 0)
        throw new Error(`Undeclared structured reference ${key}.`);
      source += renderCheatsheetReference(reference);
      formatted++;
      index = groupEnd;
      continue;
    }
    if (command2 === "Topic") {
      while (end < input.source.length && /\s/u.test(input.source[end] ?? ""))
        end++;
      if (input.source[end] === "[") {
        const closing = input.source.indexOf("]", end + 1);
        if (closing < 0) throw new Error("Unclosed topic identity.");
        end = closing + 1;
      }
    }
    for (let remaining = identityArguments[command2] ?? 0; remaining > 0; remaining--) {
      end = texArgumentStart(input.source, end);
      if (input.source[end] !== "{") break;
      end = texGroupEnd(input.source, end);
    }
    source += input.source.slice(index, end);
    index = end;
  }
  return { source, formatted };
}

// src/cheatsheet/review-package.ts
import { randomUUID } from "node:crypto";
import { lstat as lstat4, mkdir as mkdir5, readFile as readFile11, rm as rm2, writeFile as writeFile5 } from "node:fs/promises";
import { basename as basename4, dirname as dirname6, join as join9 } from "node:path";

// src/cheatsheet/package-publication.ts
import { mkdir as mkdir4, readFile as readFile10, readdir as readdir3, realpath as realpath5 } from "node:fs/promises";
import { basename as basename3, dirname as dirname5, join as join8, resolve as resolve4 } from "node:path";

// src/mounted/seed-file.ts
import { lstat as lstat3, mkdir as mkdir3, readFile as readFile9, writeFile as writeFile4 } from "node:fs/promises";
import { dirname as dirname4, isAbsolute as isAbsolute5, relative as relative4, resolve as resolve3 } from "node:path";

// src/operational-error.ts
var OperationalError = class extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
    this.name = "OperationalError";
  }
  code;
  details;
};

// src/seed/seed-operation-bytes.ts
function seedFileBytes(operation) {
  if (operation.kind !== "file") {
    throw new OperationalError(
      "invalid-config",
      `Directory seed operation cannot carry bytes: ${operation.path}.`
    );
  }
  if (operation.contentsBase64 === void 0) {
    return Buffer.from(operation.contents ?? "", "utf8");
  }
  if (operation.contents !== void 0 || !isCanonicalBase64(operation.contentsBase64)) {
    throw new OperationalError(
      "invalid-config",
      `Binary seed operation is not canonical: ${operation.path}.`
    );
  }
  return Buffer.from(operation.contentsBase64, "base64");
}
function isCanonicalBase64(source) {
  if (source.length % 4 !== 0) return false;
  return Buffer.from(source, "base64").toString("base64") === source;
}

// src/mounted/ensure-materialized.ts
import { execFile as execFile4 } from "node:child_process";
import { promisify as promisify4 } from "node:util";
var executeFile = promisify4(execFile4);

// src/mounted/seed-file.ts
async function createSeedOperation(root, operation) {
  const path = containedSeedPath(root, operation.path);
  if (operation.kind === "directory") {
    await mkdir3(path);
    return;
  }
  await mkdir3(dirname4(path), { recursive: true });
  await writeFile4(path, seedFileBytes(operation), { flag: "wx" });
}
async function optionalLstat(path) {
  try {
    return await lstat3(path);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return void 0;
    throw error;
  }
}
function containedSeedPath(root, operationPath) {
  const candidate = resolve3(root, operationPath);
  const pathFromRoot = relative4(root, candidate);
  if (pathFromRoot === "" || pathFromRoot === ".." || pathFromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute5(pathFromRoot)) {
    throw new OperationalError(
      "out-of-root",
      `Seed operation escapes its target root: ${operationPath}.`
    );
  }
  return candidate;
}
function isNodeError(error) {
  return error instanceof Error;
}

// src/cheatsheet/package-publication.ts
async function publishCheatsheetPackage(staging, destination, checkpoint) {
  const requested = resolve4(destination);
  const root = join8(await realpath5(dirname5(requested)), basename3(requested));
  await mkdir4(root);
  const identities = /* @__PURE__ */ new Map();
  try {
    const claim = await recordDirectoryIdentity(root, identities);
    await verifyDirectories(identities);
    await createSeedOperation(root, {
      kind: "file",
      path: ".package-publication.json",
      contents: `${JSON.stringify({
        schemaVersion: 1,
        ...claim,
        state: "claimed; completion requires package checksums and verification"
      })}
`
    });
    await checkpoint?.();
    await copyTree(staging, root, "", identities);
    await verifyDirectories(identities);
  } catch (error) {
    throw new Error(
      `Package publication incomplete; destination retained for reconciliation at ${root}. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
}
async function copyTree(staging, destination, path, identities) {
  for (const entry of (await readdir3(join8(staging, path), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const child = path === "" ? entry.name : `${path}/${entry.name}`;
    await verifyDirectories(identities);
    let operation;
    if (entry.isDirectory()) operation = { kind: "directory", path: child };
    else if (entry.isFile())
      operation = {
        kind: "file",
        path: child,
        contentsBase64: (await readFile10(join8(staging, child))).toString(
          "base64"
        )
      };
    else
      throw new Error(`Staged package contains a nonordinary entry: ${child}.`);
    await verifyDirectories(identities);
    await createSeedOperation(destination, operation);
    if (operation.kind === "directory") {
      await recordDirectoryIdentity(join8(destination, child), identities);
      await copyTree(staging, destination, child, identities);
    }
    await verifyDirectories(identities);
  }
}
async function recordDirectoryIdentity(path, identities) {
  const metadata = await optionalLstat(path);
  if (metadata === void 0 || !metadata.isDirectory() || metadata.isSymbolicLink() || await realpath5(path) !== path)
    throw new Error(
      "Package directory identity is unavailable or traverses a symbolic link."
    );
  const identity = { device: metadata.dev, inode: metadata.ino };
  identities.set(path, identity);
  return identity;
}
async function verifyDirectories(identities) {
  for (const [path, expected] of identities) {
    const metadata = await optionalLstat(path);
    if (metadata === void 0 || !metadata.isDirectory() || metadata.isSymbolicLink() || metadata.dev !== expected.device || metadata.ino !== expected.inode || await realpath5(path) !== path)
      throw new Error(
        "Package directory identity changed; publication refused."
      );
  }
}

// src/cheatsheet/review-package.ts
async function addFile(input) {
  const destination = join9(input.root, input.path);
  await mkdir5(dirname6(destination), { recursive: true });
  await writeFile5(destination, input.bytes);
  input.checksums.push(
    `${sha256Bytes(await readFile11(destination))}  ${input.path}`
  );
}
async function verifyChecksums(root, checksums) {
  for (const line of checksums) {
    const separator = line.indexOf("  ");
    const expected = line.slice(0, separator);
    const path = line.slice(separator + 2);
    if (sha256Bytes(await readFile11(join9(root, path))) !== expected) {
      throw new Error(`Packaged checksum failed for ${path}.`);
    }
  }
}
async function createCheatsheetReviewPackage(input) {
  const manifestPackagePath = "evidence/manifest.json";
  const evidence = await loadCheatsheetEvidence({
    ...input,
    requireCanonicalTemplate: input.requireCanonicalTemplate ?? true
  });
  assertCheatsheetReleaseReady(evidence);
  try {
    await lstat4(input.destination);
    throw new Error("Review package destination already exists.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const parent = dirname6(input.destination);
  await mkdir5(parent, { recursive: true });
  const staging = join9(parent, `.cheatsheet-review-${randomUUID()}`);
  await mkdir5(staging);
  try {
    const checksums = [];
    const texName = basename4(evidence.manifest.artifact.releaseTex);
    const pdfName = basename4(evidence.manifest.artifact.releasePdf);
    await addFile({
      root: staging,
      path: texName,
      bytes: evidence.releaseBytes,
      checksums
    });
    await addFile({
      root: staging,
      path: pdfName,
      bytes: evidence.releasedPdf,
      checksums
    });
    await addFile({
      root: staging,
      path: manifestPackagePath,
      bytes: evidence.manifestBytes,
      checksums
    });
    await addFile({
      root: staging,
      path: "evidence/coverage.csv",
      bytes: evidence.coverageBytes,
      checksums
    });
    const authoringFiles = [];
    const sourceFiles = [];
    const sourceProvenance = [];
    for (const [index, source] of evidence.manifest.sources.entries()) {
      const bytes = await readFile11(
        await resolveModuleFile(input.moduleRoot, source.path)
      );
      if (sha256Bytes(bytes) !== source.sha256)
        throw new Error(`${source.path} changed before packaging.`);
      const packagedPath = `evidence/sources/${String(index + 1).padStart(4, "0")}/${basename4(source.path)}`;
      await addFile({ root: staging, path: packagedPath, bytes, checksums });
      sourceFiles.push(packagedPath);
      sourceProvenance.push({ ...source, packagedPath });
    }
    await addFile({
      root: staging,
      path: "evidence/source-provenance.json",
      bytes: `${JSON.stringify(sourceProvenance, null, 2)}
`,
      checksums
    });
    if (evidence.manifest.authoring.kind === "fragments") {
      for (const fragment of evidence.manifest.authoring.fragments) {
        const relativeFragment = fragment.path.slice(
          evidence.manifest.artifact.support.length + 1
        );
        const bundlePath = `authoring/${relativeFragment}`;
        const bytes = await readFile11(
          await resolveModuleFile(input.moduleRoot, fragment.path)
        );
        if (sha256Bytes(bytes) !== fragment.sha256) {
          throw new Error(
            `${fragment.path} no longer matches its declared SHA-256.`
          );
        }
        await addFile({
          root: staging,
          path: bundlePath,
          bytes,
          checksums
        });
        authoringFiles.push(bundlePath);
      }
    }
    const construction = constructionFor(evidence.manifest.authoring);
    if (construction !== void 0) {
      const packagedInputs = [];
      for (const [index, inputFile] of [
        construction.recipe,
        ...construction.inputs
      ].entries()) {
        const bytes = await readFile11(
          await resolveModuleFile(input.moduleRoot, inputFile.path)
        );
        if (sha256Bytes(bytes) !== inputFile.sha256)
          throw new Error(`${inputFile.path} changed before packaging.`);
        const packagedPath = `construction/${String(index).padStart(4, "0")}/${basename4(inputFile.path)}`;
        await addFile({ root: staging, path: packagedPath, bytes, checksums });
        authoringFiles.push(packagedPath);
        packagedInputs.push({
          ...inputFile,
          role: index === 0 ? "recipe" : "input",
          packagedPath
        });
      }
      const provenancePath = "evidence/construction-provenance.json";
      await addFile({
        root: staging,
        path: provenancePath,
        bytes: `${JSON.stringify({ ...construction, packagedInputs }, null, 2)}
`,
        checksums
      });
      authoringFiles.push(provenancePath);
    }
    const verification = await verifyPortableCheatsheetRelease({
      requireCanonicalTemplate: input.requireCanonicalTemplate ?? true,
      source: decodeCheatsheetText(
        await readFile11(join9(staging, texName)),
        texName
      ),
      releasedPdf: await readFile11(join9(staging, pdfName)),
      filename: texName,
      constraints: evidence.manifest.constraints,
      requiredLabels: evidence.coverage.flatMap(
        ({ artifactLocator }) => artifactLocator === void 0 ? [] : [artifactLocator]
      )
    });
    const verificationPath = "evidence/package-verification.json";
    await addFile({
      root: staging,
      path: verificationPath,
      bytes: `${JSON.stringify(verification, null, 2)}
`,
      checksums
    });
    checksums.sort();
    await writeFile5(
      join9(staging, "SHA256SUMS"),
      `${checksums.join("\n")}
`,
      "utf8"
    );
    await verifyChecksums(staging, checksums);
    await writeFile5(
      join9(staging, "README.md"),
      `# Cheatsheet review package

This exact package passed isolated compilation and release comparison. Recompile its single dependency-free top-level release source from this directory:

\`\`\`sh
latexmk -norc -pdf -interaction=nonstopmode -halt-on-error -no-shell-escape ./*.tex
\`\`\`

Exact cited source bytes and module-relative locators are packaged under \`evidence/sources/\` with \`evidence/source-provenance.json\`. Coverage completeness and mathematical correctness require semantic review. Review state is recorded in \`${manifestPackagePath}\`; package verification is in \`${verificationPath}\`. A passed review names this package's exact PDF digest.
`,
      "utf8"
    );
    await publishCheatsheetPackage(staging, input.destination);
    await verifyChecksums(input.destination, checksums);
    await rm2(staging, { recursive: true, force: true });
    return {
      files: [
        texName,
        pdfName,
        manifestPackagePath,
        "evidence/coverage.csv",
        ...sourceFiles,
        "evidence/source-provenance.json",
        ...authoringFiles,
        verificationPath,
        "SHA256SUMS",
        "README.md",
        ".package-publication.json"
      ],
      checksums,
      verification
    };
  } catch (error) {
    await rm2(staging, { recursive: true, force: true });
    throw error;
  }
}

// src/cheatsheet/cli.ts
var usage = `Usage:
  cheatsheet-tool schema
  cheatsheet-tool template --mode dense|open-book
  cheatsheet-tool doctor
  cheatsheet-tool prepare --module-root <absolute-path> --module-code <code> --assessment <name>
  cheatsheet-tool locate --module-root <absolute-path> (--manifest <module-relative-path> | --pdf <module-relative-pdf> --pdf-sha256 <digest>) --query <printed-label> [--crop-directory <new-external-scratch-directory> [--crop-context page]]
  cheatsheet-tool audit --module-root <absolute-path> --manifest <module-relative-path> [--template canonical|historical]
  cheatsheet-tool fit --module-root <absolute-path> --manifest <module-relative-path> --measurements <json-path>
  cheatsheet-tool verify --module-root <absolute-path> --manifest <module-relative-path> [--evidence-directory <new-module-relative-support-directory>] [--template canonical|historical]
  cheatsheet-tool present-references --module-root <absolute-path> --source <module-relative-tex> --references <module-relative-json>
  cheatsheet-tool preservation --module-root <absolute-path> --manifest <module-relative-path> --baseline-tex <module-relative-path> --baseline-sha256 <digest> [--policy exact|preserve-existing]
  cheatsheet-tool regeneration-check --module-root <absolute-path> --manifest <module-relative-path> --candidate <scratch-module-relative-path> --construction <module-relative-json-path>
  cheatsheet-tool package-review --module-root <absolute-path> --manifest <module-relative-path> --destination <absolute-path> [--template canonical|historical]`;
var inputSchema = {
  runtime: {
    minimumNodeMajor: 24,
    requiredExecutables: cheatsheetExecutables,
    discovery: "PATH plus conventional bundled locations; ACADEMIC_OS_TOOL_PATH overrides discovery"
  },
  commands: {
    doctor: [],
    template: ["--mode"],
    prepare: ["--module-root", "--module-code", "--assessment"],
    locate: [
      "--module-root",
      "--manifest",
      "--pdf",
      "--pdf-sha256",
      "--query",
      "--crop-directory",
      "--crop-context"
    ],
    audit: ["--module-root", "--manifest", "--template"],
    fit: ["--module-root", "--manifest", "--measurements"],
    verify: [
      "--module-root",
      "--manifest",
      "--evidence-directory",
      "--template"
    ],
    "present-references": ["--module-root", "--source", "--references"],
    preservation: [
      "--module-root",
      "--manifest",
      "--baseline-tex",
      "--baseline-sha256",
      "--policy"
    ],
    "regeneration-check": [
      "--module-root",
      "--manifest",
      "--candidate",
      "--construction"
    ],
    "package-review": [
      "--module-root",
      "--manifest",
      "--destination",
      "--template"
    ]
  },
  canonicalTemplate: canonicalTemplateIdentity,
  canonicalContent: {
    roles: canonicalHighlightRoles,
    commands: canonicalContentCommands,
    denseCommands: canonicalDenseCommands,
    sectionGroups: canonicalSectionGroups,
    environments: canonicalContentEnvironments
  },
  manifest: {
    format: "JSON",
    currentFilename: "manifest.json",
    encoding: {
      numbers: "finite JSON numbers without negative zero or unsafe integers",
      duplicateKeys: "refused"
    },
    schemaVersion: 1,
    requiredTopLevel: [
      "schema_version",
      "artifact",
      "authoring",
      "constraints",
      "sources",
      "coverage",
      "release"
    ],
    sourceAuthorities: cheatsheetAuthorities,
    layouts: {
      mode: cheatsheetLayouts,
      pages: ["exact", "maximum", "unlimited"],
      openBook: { columns: 2, bodyPt: 8 }
    },
    releaseReview: {
      status: ["unreviewed", "pending", "passed"],
      passedReviewDigestKey: "reviewed_pdf_sha256"
    }
  },
  coverage: {
    format: "CSV",
    exactHeader: cheatsheetCoverageHeader
  },
  measurements: cheatsheetMeasurementSchema
};
async function doctor() {
  const run4 = promisify5(execFile5);
  const executables = await Promise.all(
    cheatsheetExecutables.map(async (name) => {
      const path = findCheatsheetExecutable(name);
      if (path === void 0) return { name, status: "missing" };
      try {
        const arguments_ = name === "latexmk" ? ["-norc", "-version"] : name === "kpsewhich" ? ["--version"] : ["-v"];
        const result = await run4(path, arguments_, {
          encoding: "utf8",
          timeout: 15e3,
          env: { ...process.env, PATH: cheatsheetExecutablePath() }
        });
        return {
          name,
          path,
          status: "available",
          version: `${result.stdout}${result.stderr}`.trim().slice(0, 4096)
        };
      } catch (error) {
        return {
          name,
          path,
          status: "failed",
          error: error instanceof Error ? error.message : String(error)
        };
      }
    })
  );
  const nodeReady = Number(process.versions.node.split(".")[0]) >= inputSchema.runtime.minimumNodeMajor;
  const node = {
    executable: process.execPath,
    version: process.version,
    minimumMajor: inputSchema.runtime.minimumNodeMajor,
    status: nodeReady ? "available" : "unsupported"
  };
  const ready = nodeReady && executables.every(({ status }) => status === "available");
  process.stdout.write(
    `${JSON.stringify({ schemaVersion: 1, status: ready ? "ready" : "incomplete", entrypointSha256: sha256Bytes(await readFile12(fileURLToPath(import.meta.url))), node, executables }, null, 2)}
`
  );
  if (!ready) process.exitCode = 2;
}
function flags(arguments_) {
  const parsed = /* @__PURE__ */ new Map();
  for (let index = 0; index < arguments_.length; index += 2) {
    const flag = arguments_[index];
    const value = arguments_[index + 1];
    if (flag === void 0 || !flag.startsWith("--") || value === void 0) {
      throw new Error(usage);
    }
    if (parsed.has(flag)) throw new Error(`Duplicate ${flag}.`);
    parsed.set(flag, value);
  }
  return parsed;
}
function requiredFlag(parsed, name) {
  const value = parsed.get(name);
  if (value === void 0) throw new Error(`Missing ${name}.
${usage}`);
  return value;
}
async function main() {
  const [operation, ...rest] = process.argv.slice(2);
  if (operation === "schema" && rest.length === 0) {
    process.stdout.write(
      `${JSON.stringify({ ...inputSchema, entrypointSha256: sha256Bytes(await readFile12(fileURLToPath(import.meta.url))) }, null, 2)}
`
    );
    return;
  }
  if (operation === "doctor" && rest.length === 0) {
    await doctor();
    return;
  }
  if (operation !== "template" && operation !== "prepare" && operation !== "locate" && operation !== "audit" && operation !== "fit" && operation !== "verify" && operation !== "present-references" && operation !== "preservation" && operation !== "regeneration-check" && operation !== "package-review") {
    throw new Error(usage);
  }
  const parsed = flags(rest);
  const allowed = inputSchema.commands[operation];
  for (const flag of parsed.keys()) {
    if (!allowed.includes(flag))
      throw new Error(`Unknown ${flag}.`);
  }
  if (operation === "template") {
    const mode = requiredFlag(parsed, "--mode");
    if (mode !== "dense" && mode !== "open-book")
      throw new Error("Template mode must be dense or open-book.");
    process.stdout.write(renderCanonicalCheatsheetTemplate(mode));
    return;
  }
  const selectedTemplate = parsed.get("--template");
  if (selectedTemplate !== void 0 && selectedTemplate !== "canonical" && selectedTemplate !== "historical")
    throw new Error(
      "--template must be canonical or historical. Historical is for unchanged prior releases."
    );
  const requireCanonicalTemplate = selectedTemplate === "canonical" || selectedTemplate !== "historical" && (operation === "verify" || operation === "package-review");
  const moduleRoot = requiredFlag(parsed, "--module-root");
  if (operation === "prepare") {
    const result2 = await prepareCheatsheet({
      moduleRoot,
      moduleCode: requiredFlag(parsed, "--module-code"),
      assessment: requiredFlag(parsed, "--assessment")
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    if (result2.status === "needs-choice") process.exitCode = 2;
    return;
  }
  if (operation === "locate") {
    const manifestPath2 = parsed.get("--manifest");
    const pdfPath = parsed.get("--pdf");
    const pdfSha256 = parsed.get("--pdf-sha256");
    const cropDirectory = parsed.get("--crop-directory");
    const cropContext = parsed.get("--crop-context");
    if (cropContext !== void 0 && cropContext !== "page")
      throw new Error("--crop-context must be page.");
    const result2 = await locateCheatsheet({
      moduleRoot,
      query: requiredFlag(parsed, "--query"),
      ...manifestPath2 === void 0 ? {} : { manifestPath: manifestPath2 },
      ...pdfPath === void 0 ? {} : { pdfPath },
      ...pdfSha256 === void 0 ? {} : { pdfSha256 },
      ...cropDirectory === void 0 ? {} : { cropDirectory },
      ...cropContext === void 0 ? {} : { cropContext }
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    return;
  }
  if (operation === "present-references") {
    const source = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--source")
    );
    const references2 = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--references")
    );
    const result2 = formatCheatsheetReferences({
      source: source.text,
      references: parseCheatsheetReferences(JSON.parse(references2.text))
    });
    process.stdout.write(
      `${JSON.stringify({ ...result2, sourceSha256: source.sha256, referencesSha256: references2.sha256, candidateSha256: sha256Bytes(Buffer.from(result2.source, "utf8")), published: false }, null, 2)}
`
    );
    return;
  }
  const manifestPath = requiredFlag(parsed, "--manifest");
  if (operation === "package-review") {
    const result2 = await createCheatsheetReviewPackage({
      moduleRoot,
      manifestPath,
      destination: requiredFlag(parsed, "--destination"),
      requireCanonicalTemplate
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    return;
  }
  if (operation === "fit") {
    const result2 = await fitCheatsheetRelease({
      moduleRoot,
      manifestPath,
      measurementsPath: requiredFlag(parsed, "--measurements")
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    if (result2.kind === "blocked" || result2.kind === "user-choice")
      process.exitCode = 2;
    return;
  }
  if (operation === "regeneration-check") {
    const manifestDocument = await readCheatsheetManifestDocument({
      moduleRoot,
      manifestPath
    });
    const manifest = manifestDocument.manifest;
    if (manifest.authoring.kind !== "self-contained")
      throw new Error(
        "Staged transformed regeneration applies to self-contained authority."
      );
    if (manifest.release.texSha256 !== manifest.authoring.sha256)
      throw new Error(
        "Regeneration base TeX digest disagrees with its authoring authority."
      );
    const receipt = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--construction")
    );
    const result2 = await checkCheatsheetRegenerationCandidate({
      moduleRoot,
      authoring: manifest.authoring,
      candidatePath: requiredFlag(parsed, "--candidate"),
      construction: parseCheatsheetConstruction(JSON.parse(receipt.text))
    });
    process.stdout.write(
      `${JSON.stringify({ ...result2, scope: "Staged candidate and current authoritative TeX only; full audit and verification are required after promotion." }, null, 2)}
`
    );
    return;
  }
  const evidence = await loadCheatsheetEvidence({
    moduleRoot,
    manifestPath,
    requireCanonicalTemplate
  });
  if (operation === "preservation") {
    const baseline = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--baseline-tex")
    );
    if (baseline.sha256 !== requiredFlag(parsed, "--baseline-sha256"))
      throw new Error(
        "Typography baseline no longer matches its frozen SHA-256."
      );
    const policy = parsed.get("--policy") ?? "exact";
    if (policy !== "exact" && policy !== "preserve-existing")
      throw new Error(
        "Preservation policy must be exact or preserve-existing."
      );
    const result2 = assertCheatsheetMathematicsPreserved({
      baseline: baseline.text,
      candidate: evidence.releaseSource,
      policy
    });
    process.stdout.write(
      `${JSON.stringify({ ...result2, baselineTexSha256: baseline.sha256, candidateTexSha256: sha256Bytes(evidence.releaseBytes), pdfSha256: evidence.manifest.release.pdfSha256 }, null, 2)}
`
    );
    return;
  }
  if (operation === "audit") {
    process.stdout.write(
      `${JSON.stringify(
        {
          artifact: evidence.manifest.artifact.id,
          manifest: {
            path: manifestPath,
            sha256: evidence.manifestSha256,
            format: "json"
          },
          template: evidence.template,
          coverageItems: evidence.coverage.length,
          texSha256: evidence.manifest.release.texSha256,
          pdfSha256: evidence.manifest.release.pdfSha256,
          review: evidence.manifest.release.review,
          completenessInventory: {
            status: evidence.manifest.sources.every(
              (source) => source.requiredLocators !== void 0
            ) ? "declared-bounded" : evidence.manifest.sources.some(
              (source) => source.requiredLocators !== void 0
            ) ? "partly-declared" : "undeclared",
            sourceIds: evidence.manifest.sources.filter((source) => source.requiredLocators !== void 0).map(({ id }) => id),
            scope: "Declared inventory only; original-source completeness requires independent review."
          }
        },
        null,
        2
      )}
`
    );
    return;
  }
  assertCheatsheetReleaseReady(evidence);
  const evidenceDirectory = parsed.get("--evidence-directory");
  if (evidenceDirectory !== void 0 && (!evidenceDirectory.startsWith(`${evidence.manifest.artifact.support}/`) || evidenceDirectory.includes("\\") || evidenceDirectory.split("/").some((part) => ["", ".", ".."].includes(part)))) {
    throw new Error(
      "--evidence-directory must be a normalized new directory beneath artifact.support."
    );
  }
  const result = await verifyPortableCheatsheetRelease({
    requireCanonicalTemplate,
    source: evidence.releaseSource,
    releasedPdf: evidence.releasedPdf,
    filename: evidence.manifest.artifact.releaseTex,
    constraints: evidence.manifest.constraints,
    requiredLabels: evidence.coverage.flatMap(
      ({ artifactLocator }) => artifactLocator === void 0 ? [] : [artifactLocator]
    ),
    ...evidenceDirectory === void 0 ? {} : {
      evidenceDestination: await resolveNewModuleDirectory(
        moduleRoot,
        evidenceDirectory
      )
    }
  });
  if (evidenceDirectory !== void 0 && result.buildEvidence !== void 0) {
    result.buildEvidence = rebaseCheatsheetBuildEvidence(
      result.buildEvidence,
      evidenceDirectory
    );
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}
`);
}
try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stdout.write(
    `${JSON.stringify({ schemaVersion: 1, status: "failed", error: { code: "cheatsheet-operation-failed", message } })}
`
  );
  process.exitCode = 1;
}
