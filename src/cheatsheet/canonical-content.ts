export const canonicalContentCommands = `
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
`
  .trim()
  .split(/\s+/u);

export const canonicalContentEnvironments = [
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
  "split",
];
export const canonicalHighlightRoles = [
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
  "answer",
];
const highlightRoles = new Set(canonicalHighlightRoles);
const roleCommands = new Set([
  "NamedResult",
  "TaggedStatement",
  "HighlightedStatement",
  "PassageHighlight",
  "HighlightTag",
]);
const positionEnvironments = new Set(["aligned", "alignedat", "gathered"]);
const commands = new Set(canonicalContentCommands);
export const canonicalDenseCommands = [
  "SectionGroup",
  "SheetPageGuides",
  "SheetColumnBreak",
  "SheetPageBreak",
];
const finalsCommands = new Set(canonicalDenseCommands);
export const canonicalSectionGroups = [
  "foundations",
  "methods",
  "applications",
  "review",
];
const sectionGroups = new Set(canonicalSectionGroups);
const displayCommands = new Set(["dfrac", "dbinom", "displaystyle"]);
const displayEnvironments = /^(?:equation|align|gather)\*?$/u;
const environments = new Set(canonicalContentEnvironments);
const symbols = new Set([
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
  "\t",
  "\n",
  "\r",
  "|",
  ".",
  "[",
  "]",
]);

function afterTrivia(body: string, start: number): number {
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

export function assertCanonicalCheatsheetContent(
  body: string,
  layout: "standard" | "finals" | "inline-finals",
): void {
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
      if (symbol === undefined || !symbols.has(symbol))
        throw new Error(
          "Canonical content contains an unsupported control symbol.",
        );
      if (symbol === "\\" && body[afterTrivia(body, index + 1)] === "[")
        throw new Error("Canonical content rejects custom line-break spacing.");
      if (inline && (symbol === "[" || symbol === "]"))
        throw new Error("Canonical dense mathematics uses inline sizing.");
      continue;
    }
    const command = body.slice(start, index);
    if (inline && displayCommands.has(command))
      throw new Error("Canonical dense mathematics uses inline sizing.");
    if (!commands.has(command) && !(finals && finalsCommands.has(command)))
      throw new Error(
        `Canonical content does not support \\${command}; use the fixed semantic interface.`,
      );
    if (
      finals &&
      groupDepth === 0 &&
      (command === "SourceBlock" || command === "MajorBlock")
    )
      hasSourceSection = true;
    if (
      finals &&
      command === "Topic" &&
      (!hasSourceSection || groupDepth !== 0)
    )
      throw new Error(
        "Canonical dense topics must begin inside a source section.",
      );
    if (roleCommands.has(command)) {
      const role = /^\{([a-z]+)\}/u.exec(
        body.slice(afterTrivia(body, index)),
      )?.[1];
      if (role === undefined || !highlightRoles.has(role))
        throw new Error(
          "Canonical semantic highlights require one literal enumerated palette role.",
        );
    }
    if (command === "SectionGroup") {
      const group = /^\{([a-z]+)\}/u.exec(
        body.slice(afterTrivia(body, index)),
      )?.[1];
      if (group === undefined || !sectionGroups.has(group))
        throw new Error(
          "Canonical section bars require a fixed section group.",
        );
    }
    if (
      command === "SheetPageGuides" &&
      !/^\{[1-9][0-9]?\}/u.test(body.slice(afterTrivia(body, index)))
    )
      throw new Error("Canonical column guides need a literal page number.");
    if (command === "begin" || command === "end") {
      const environment = /^\s*\{([A-Za-z*]+)\}/u.exec(body.slice(index));
      if (environment?.[1] === undefined || !environments.has(environment[1]))
        throw new Error(
          "Canonical content contains an unsupported environment.",
        );
      if (inline && displayEnvironments.test(environment[1]))
        throw new Error("Canonical dense mathematics uses inline sizing.");
      if (command === "begin") {
        const remainder = body.slice(
          afterTrivia(body, index + environment[0].length),
        );
        if (
          remainder.startsWith("[") &&
          (!positionEnvironments.has(environment[1]) ||
            !/^\[[tcb]\]/u.test(remainder))
        )
          throw new Error(
            "Canonical math environments permit only literal t, c or b positioning where supported.",
          );
      }
    }
    index--;
  }
  if (finals && !hasSourceSection)
    throw new Error("Canonical dense content needs a source section.");
}
