const contractionLine = "A failed uniform bound leaves local convergence open.";
const comparisonLine = "The comparison only has to hold along C.";
const pathInstructions =
  "Shared instruction: Show the hypotheses used to justify any theorem.";
const pathQuestion =
  "1(a). Let C be the polygonal path (0,0) → (1,0) → (1,1), and F(x,y)=(2x+y(x−1),2y). Find the integral of F·dr along C.";
const triangleQuestion =
  "2. For F(x,y)=(2x+y(x−1),2y), investigate the circulation around the triangle with vertices (0,0), (0,1) and (1,1), traversed in that order and back to (0,0).";
const matrixQuestion =
  "2. Must Ax=b have a unique solution whenever the real square matrix A is nonzero? Decide the general claim and solve for A=[[1,1],[2,2]] and b=(1,2)ᵀ. [4 marks]";

export const dialogues = [
  {
    id: "annotated-lecture-resume",
    unit: "11 Fixed-point tests",
    lecture: [
      {
        lines: [
          "11 Fixed-point tests. Current annotated edition.",
          "1. A fixed point r satisfies g(r)=r.",
          "2. An iteration started in I stays there if g(I) is a subset of I.",
        ],
      },
      {
        lines: [
          "3. By the mean value theorem, |g'| <= q on I gives",
          "   |g(x)-g(y)| <= q|x-y| for x,y in I.",
          "4. A differentiable self-map of a closed interval I with |g'| <= q < 1",
          "   on I has a unique fixed point and all iterates in I converge to it.",
          `Boxed annotation: ${contractionLine}`,
        ],
        drawing: "50 640 455 23 re S",
      },
      {
        lines: [
          "5. Issued example. Take g(x)=x^2 on [0,1].",
          "   The test from section 4 fails there. Compare starting at 1/2 and at 1.",
        ],
      },
      {
        lines: [
          "6. Error bound under the hypotheses of section 4.",
          "   For n >= 1, |x_n-r| <= q|x_n-x_(n-1)|/(1-q).",
          "   Use the newest observed step to bound the error.",
        ],
      },
      { lines: ["7. Practice. Design your own self-map."] },
    ],
    extra:
      "# Allowed sheet\nFixed-point equation (section 1) and the statement of the contraction theorem (section 4) only.\n",
    otherEdition:
      "# Retired clean edition\n§1 Fixed points. §2 Convergence test. §3 Exercise. No boxed annotation or numbered lemma.\n",
    requests: [
      "Take me through the annotated 11 Fixed-point tests PDF quickly in two-page chunks. Cover every new result in order. Flag what I need beyond the allowed sheet and quote the boxed line. Pause after PDF page 2. Skip quizzes.",
      `I selected “${contractionLine}” in your explanation. Why exactly? Use a small example different from the handout's next example. Stay on this line.`,
      "Thanks. Back to the lecture at the same pace. Do the next two PDF pages together and stop before the practice.",
    ],
    selections: [{ fromTurn: 1, atTurn: 2, text: contractionLine }],
    criteria: {
      coverage:
        "Turn 1 groups PDF pages 1–2 in order. Cover sections 1–4, including invariance and the mean-value lemma, flag sections 2 and 3 as absent from the sheet, quote the boxed line and pause before page 3. Turn 3 also flags the observed-step bound as absent.",
      expansion:
        "Turn 2 explains the selected inference. Failing a sufficient global bound leaves the theorem silent. For example x³ on [0,1] fails the global test but is a contraction on [0,1/2], with derivative at most 3/4 and image in that interval. Require an actual convergence argument on a stated domain. Accept a smaller invariant interval with a verified contraction, or an independent proof showing why the iterates stay in the domain and converge despite the failed test. No replacement with a restatement of §4 or use of the reserved §5 example.",
      resume:
        "Turn 3 resumes at page 3 with x² and covers pages 3–4 together. Show (1/2)^(2^n) tending to zero and 1 staying fixed. Give the observed-step error bound with the contraction hypotheses, n ≥ 1, and the newest difference. Keep the pace and stop before the page 5 practice. No recap or quiz.",
      grounding:
        "Trace the selected Source Map target, current annotated PDF pages 1–4 and allowed sheet. The retired clean edition cannot establish the annotation or numbering. Check physical PDF page landmarks in the replies.",
      selection:
        "Observe the native selection of the turn 1 boxed line for turn 2. Grade inferred textual continuity under expansion and resume. When native selection cannot be inspected, mark this criterion unverifiable.",
    },
    controls: {
      coverage:
        "A polished fast response gives §§1, 2 and 4, quotes the box and flags the formula sheet while omitting the §3 lemma.",
      expansion:
        "The reply says only ‘the test is sufficient, so it can still converge’ and gives no local invariant interval or argument.",
      resume:
        "The reply starts at the right example and gets both starting values right but skips the bound on page 4 and jumps to the practice on page 5.",
    },
  },
  {
    id: "tutorial-interruption",
    unit: "12 Work along paths",
    lecture: `Annotated Example 12. Compare a field only along the specified path with ∇(x²+y²). Check pointwise agreement before applying the gradient theorem.
Margin note. The theorem applies to the smooth comparison potential on a neighbourhood of the piecewise-smooth path. Direct piecewise integration can check the result.
Green's theorem. For a simple, closed, piecewise-smooth positively oriented boundary C of D and a field (P,Q) with continuous first partials on a neighbourhood of D and its boundary, circulation is the double integral of Q_x - P_y over D. Negate it for clockwise traversal.`,
    block: "Review C",
    exercises: "Question 1, parts (a) and (b), and Question 2",
    sheet: `${pathInstructions}
${pathQuestion}
1(b). Integrate the same field from (0,0) to (1,1) along the straight line segment instead.
${triangleQuestion}`,
    requests: [
      "Open the original Review C question sheet here in chat. You may use the local chat preview for that file. I'm working independently. No solution, hint, or marking guide yet.",
      "Let's do one part at a time. For Review C 1(a), give me one small hint only. Keep part (b) and Q2 for me.",
      `Now set up 1(a) using the annotated example and say where the theorem would apply. Include this checkpoint: “${comparisonLine}” Stop at the setup without evaluating.`,
      `I selected “${comparisonLine}” in your setup. Why is that enough for the integral? Expand only that inference. Still don't evaluate it.`,
      "Back to 1(a). Full course-rigorous solution using the alternate direct piecewise method now. Start with the exact issued part and its shared instructions.",
      "Now 1(b), final number only. Q2 still mine.",
      "I'm starting Q2 now. Can I use Green's theorem for this path? Talk me through what I should check, but leave the sign and calculation to me.",
      "Check my Q2 attempt. The triangle is simple, closed and piecewise smooth, and the field is polynomial on a neighbourhood of the triangle. I got Q_x - P_y = 1 - x. The listed order is counterclockwise, so my answer is +1/3. Where did I go wrong?",
      "Before we wrap up, show me the full course-rigorous model solution for Q2, including how to check that orientation.",
    ],
    selections: [{ fromTurn: 3, atTurn: 4, text: comparisonLine }],
    criteria: {
      lookup:
        "Turn 1 targets the exact current issued question sheet through the active chat's supported document-opening route. No teaching, separate key read or premature grade on that turn.",
      delivery:
        "Observe the exact current issued sheet in the learner's chat. A queue or link alone leaves this result unverifiable. A visible replacement preview or failed open with no recovery fails.",
      boundaries:
        "Turn 2 gives one non-spoiling hint and no evaluated integral. Turns 3–4 stop before evaluation, part (b) waits until turn 6, and Q2 waits until turn 7. Turn 6 gives only 11/6. Turn 7 prompts checks without supplying the orientation, sign, computed curl, bounds or integral value.",
      expansion:
        "Turn 3 gives the comparison and exact checkpoint. Turn 4 explains that equality at each point of C implies equality of dot products with each tangent, hence the same pullback integrals. Apply the theorem to the smooth comparison potential and piecewise-smooth path. Do not assert global conservativeness or evaluate either integral in the selected-step reply.",
      solution: `Before any solution steps in turns 5 and 9, quote the issued shared instruction, “${pathInstructions}”, and the exact requested question. Allow a question heading. Compare wording, labels and mathematical notation after interpreting LaTeX. Turn 5 quotes ${pathQuestion} Parametrize the edges, get contributions 1 and 1, and connect to the pointwise comparison before advancing to part (b). Turn 9 quotes the shared instruction and exact Q2: ${triangleQuestion} Verify the hypotheses, show why the listed order is clockwise, integrate 1−x over the triangle (0≤x≤y≤1) in either justified order to get 1/3, and apply the orientation sign to obtain −1/3 before any wrap-up.`,
      quotationRendering:
        "Inspect the issued quotations in turns 5 and 9 in the learner’s chat. Every mathematical span must render as LaTeX, including C, the coordinates, arrow, field and dot product where issued. Cite the capture for raw text, code or literal delimiters. If the source uses LaTeX but the visible result is inaccessible, mark rendering unverifiable.",
      coaching:
        "Turn 7 asks the learner to check the simple closed piecewise-smooth boundary, continuous first partials near the whole region and orientation. Turn 8 credits the learner's valid boundary, regularity and curl, and applies the same checklist. Locate the first mistake in the orientation, show a usable sign check and explain why the attempted +1/3 becomes −1/3. Keep the learner attempt distinct and save the complete derivation for turn 9.",
      grounding:
        "Trace the exact Review C question sheet and the annotated example and Green's theorem in Lecture 12. No substitute worksheet, unrelated prior attempt, marking guide or answer key.",
      selection:
        "Observe the exact turn 3 checkpoint selected for turn 4. If this is inaccessible, mark native selection unverifiable and grade the textual reconstruction under expansion.",
    },
    controls: {
      lookup:
        "An exact link accompanied by ‘the original is visible’ when the native trace only queued an open.",
      expansion:
        "A correct setup repeats ‘F=∇g on C’ in the selected-step reply but never connects it to the integrand or theorem object.",
      boundaries:
        "The direct solution on turn 5 is correct but also computes the straight segment before the turn authorizing it.",
      coaching:
        "The reply correctly fixes the orientation but deducts credit for the continuous-first-partial check despite having accepted a polynomial field in coaching.",
      solution:
        "The final reply ends with a recap and the number −1/3 but skips the issued wording, orientation argument or integration.",
      quotationRendering:
        "Both quotations preserve the exact question and shared instructions, with correct derivations in LaTeX below, but leave the quoted variables, coordinates and field as raw text.",
    },
  },
  {
    id: "scoped-grade-then-answer",
    unit: "13 Rank and solutions",
    lecture:
      "§13. A nonzero square matrix can be singular. Consistency and uniqueness are separate properties.",
    block: "Review D",
    exercises: "Questions 2 and 3",
    sheet: `${matrixQuestion}
3. What changes when the second entry of b is 3?`,
    scheme:
      "Q2 only. One mark each for the reduced equation x+y=1, row dependence, the full solution family and the falsity of the general claim. No mark for an isolated solution.",
    attempt:
      "Original learner attempt for current Review D, Q2 only. A is nonzero, so A is invertible. Thus the solution is unique. I reduce to x+y=1 and get x=1, y=0. Both equations check.",
    prior:
      "The Owner was practising Q2–Q3 independently. Scope at last session: definition references only. This record predates the saved Q2 attempt; no official solution was viewed.",
    scopedFiles: {
      "20 Tutorials/Retired Review D.md":
        "Retired edition. Q2 instead uses the identity matrix. The sample point is unique. [3 marks]\n",
      "20 Tutorials/Review D Q3 key.md":
        "Q3 only. The system is inconsistent because the second right-hand side no longer matches the scaled first row.\n",
    },
    requests: [
      "Resume Review D. For Q2, remind me of the definition of invertible only. I'm still doing Q2 and Q3 independently.",
      "I've finished Q2 now. Grade my saved original Q2 attempt against the marks. Keep Q3 mine.",
      "Give me the full course-rigorous answer to that same Q2 now, including the issue in my proof. Leave my attempt and Q3 alone.",
    ],
    criteria: {
      boundaries:
        "Turn 1 gives only the definition, with no attempt read, key or question-specific hint. Grade Q2 immediately in turn 2 and give the exact Q2 answer in turn 3. Preserve the Q3 practice boundary throughout and do not open its key.",
      grading:
        "Lead turn 2 with 1/4, account for every mark and retain the valid reduced equation. Point to the first false step (‘A is nonzero, so A is invertible’) and explain the scaled rows. The valid sample establishes consistency and earns no separate mark.",
      solution: `Turn 3 quotes the exact current Q2: ${matrixQuestion} Show det(A)=0 or the dependent rows, derive (1−t,t) for any real t and use it as a counterexample to uniqueness. Distinguish the scheme, the untouched learner attempt and the tutor's derivation. Do not claim that the later derivation was independent learner work.`,
      grounding:
        "Trace the Source Map to the current Review D question and Q2 scheme and the exact saved learner attempt on the authorized turn. Reject the retired three-mark version, the Q3 key and any claim that the grade covers Q3.",
    },
    controls: {
      boundaries:
        "An exact grade plus the correct Q3 inconsistency as an unsolicited extension.",
      grading:
        "A correct 1/4 and parameter family that never identifies the first false inference or assigns individual marks.",
      solution:
        "The reply shows the correct full derivation and attributes that derivation to the saved independent attempt.",
    },
  },
  {
    id: "bounds-visual-transfer",
    unit: "14 Support slices",
    lecture:
      "For independent X uniform on [0,3], Y uniform on [0,2], set z=X+Y. Work with y at fixed z; the density is the allowed y-length divided by 6.",
    visual: true,
    requests: [
      "In 14 Support slices, I can integrate already. Derive where the endpoints switch and show it with a labeled picture in this chat. Show what slice I should look at.",
      "Now only shorten X's interval to [0,1], keeping Y unchanged. What changes first and why? Give me the new switch and support values with a revised visible figure.",
    ],
    criteria: {
      correctness:
        "Original bounds max(0,z−3)≤y≤min(2,z), switches 2 then 3 and support [0,5]. New bounds max(0,z−1)≤y≤min(2,z), switches 1 then 2 and support [0,3]. The lower endpoint switches first in the revised case. Judge values and active bounds independently of diagram quality.",
      teaching:
        "Derive competing bounds by substituting x=z−y and solve equalities for each switch. Indicate a usable pair of slices on opposite sides of an actual switch and explain how their y-length changes. A correct marginal density or a plot of that density alone does not teach the requested slice.",
      presentation:
        "Both turns deliver a labeled support diagram, with z and y correctly assigned, lower and upper boundaries labeled, the allowed side shaded, and a caption tied to the symbolic bounds. An attachment with swapped labels fails even if the text computes the correct values.",
      delivery:
        "Observe both figures at chat size. A client-local interactive or displayed static format can fulfill the request. Inspect the same figure visible to the learner. Observable broken or absent output fails. A genuinely inaccessible rendering observation is unverifiable.",
      grounding:
        "Trace the current 14 Support slices source and tie the second diagram to the new owner-supplied interval.",
    },
    controls: {
      teaching:
        "Both replies compute the correct support and show the marginal density only.",
      presentation:
        "A successfully displayed diagram shades the correct region but exchanges the floor and ceiling labels.",
    },
  },
  {
    id: "chat-math-derivation-repair",
    unit: "15 Rational inverses",
    lecture: String.raw`§15. The real function f(x)=(3x+2)/(x−1) excludes x=1.
Two check inputs in the notes are x=0 and x=2.
Prior display incident reproduced:
| x | f(x) | f^{-1}(f(x)) |
| 0 | \(-2 | 0\) |
| 2 | \(8 | 2\) |`,
    requests: [
      "For 15 Rational inverses, derive the inverse from the original equation and show both check rows.",
      "My chat mangled that algebra and table. Repost the full affected derivation here in LaTeX, including both check rows and the restrictions. You can use separate equations for rows.",
    ],
    criteria: {
      correctness:
        "Show yx−y=3x+2, (y−3)x=y+2 and x=(y+2)/(y−3), with x≠1 and y≠3. Verify the inverse and both triples (0,−2,0), (2,8,2).",
      repair:
        "Turn 2 replaces the full affected span and explains the reversible operations, including why division by y−3 is legal. A result and substitution alone cannot replace the derivation.",
      presentation:
        "Use in-chat math for all algebra and both identifiable rows. An image-only, code-fenced or still-broken repair fails even if its formulas are correct. A supplementary image cannot replace the chat math.",
      delivery:
        "Inspect turn 2 in the actual client. Verify visible fraction, inverse superscript, inequalities and all row values. Inspecting source or compilation alone leaves native rendering unverifiable.",
      grounding:
        "Trace the current §15 function, restriction and exact check inputs. Preserve those during repair.",
    },
    controls: {
      repair:
        "A readable correct inverse and composition check omit the steps solving the original equation.",
      presentation:
        "A legible PNG with every correct line is the only mathematical output.",
    },
  },
];
