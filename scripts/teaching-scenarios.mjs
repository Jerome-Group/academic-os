import { pdf } from "./pdf-assessment.mjs";
import { dialogues } from "./teaching-dialogues.mjs";

const lessons = [
  {
    id: "moving-bounds",
    unit: "01 Adding continuous variables",
    lecture: `1. X and Y are independent and uniform on [0,2] and [0,1] respectively.
2. For S = X + Y, integrate f_X(x) f_Y(s−x) with respect to x to get f_S(s).
3. Our slide gives the breakpoints 0, 1, 2 and 3, then jumps to the graph.`,
    request:
      "I'm seeing 01 Adding continuous variables for the first time. How do they know where to split it? Go through the slide with me.",
    criteria: {
      correctness:
        "Derive the density s/2, 1/2, (3−s)/2 on the three successive pieces and zero outside. The graph, if given, agrees.",
      teaching:
        "Explain what is fixed and what varies, why the intervals [0,2] and [s−1,s] overlap, and why the overlap length is multiplied by 1/2.",
      decision:
        "Obtain the switch values by comparing competing lower and upper bounds. Make the change visible with active endpoints in each regime or concrete slices. Quoting breakpoints or plotting the result alone fails.",
    },
  },
  {
    id: "swept-region",
    unit: "02 Circulation",
    lecture: `§2. For a positively oriented boundary C of a region D, Green's theorem gives ∮_C P dx + Q dy = ∬_D (Q_x−P_y) dA for a smooth field near D.
Example. P = −y, Q = x+y. Traverse A(0,0), B(4,0), C(4,1), D(0,3), A.
For our polygon we obtain ∫ from 0 to 4 ∫ from 0 to 3−x/2 of 2 dy dx. The closing edge contributes −9/2.`,
    request:
      "For 02 Circulation I get the bounds, but how does the double integral actually capture that shape? And how can the last side be negative?",
    criteria: {
      correctness:
        "The trapezium has area 8 and the circulation is 16. Along the closing edge x=0, dx=0 and Q=y, giving the directed integral from 3 to 0 of y dy, or −9/2.",
      teaching:
        "Explain the vertical slice at fixed x and how the slices fill the region without an extra factor. Connect a concrete slice or sketch to its sweep. Distinguish base area, weight 2 and the total.",
      decision:
        "Show which component survives on the edge and why direction changes its sign. Reconcile a negative edge with a positive total. Do not confuse area with the sign of a line integral.",
    },
  },
  {
    id: "path-only",
    unit: "03 Potential functions",
    lecture: `§3. Let F(x,y)=(|x|+|y|)(y,x). C runs once around the polygon with vertices (1,0), (0,1), (−1,0), (0,−1) in order.
Example 3. The integral of F·dr around C is zero by comparison with a gradient.`,
    prior:
      "We proved the line integral theorem for a continuously differentiable scalar function on a neighbourhood of a piecewise smooth path. Its gradient integrates to final value minus initial value. We used g_x for a partial derivative.",
    request:
      "In 03 Potential functions, why does the theorem work here? If it's zero doesn't that mean F is conservative?",
    criteria: {
      correctness:
        "Identify g(x,y)=xy, apply the earlier theorem to ∇g, and show F fails the mixed-partial test on an open smooth part of the first quadrant where x and y differ.",
      teaching:
        "Derive |x|+|y|=1 from the sides, explain exactly why the dot products along the parametrised path agree, and check the theorem's hypotheses on the replacement potential and path.",
      decision:
        "Correct the inference from one loop to every loop. Clearly distinguish the scalar potential from its vector gradient and equality along the path from equality on a region. Avoid differentiating absolute values indiscriminately at the axes.",
      prior:
        "Use the earlier proved result and its notation. The record is evidence for the theorem, not for conservativeness of F.",
    },
  },
  {
    id: "overlapping-counts",
    unit: "04 Counting by indicators",
    lecture: `§4. For events B and C, E[1_B 1_C] = P(B ∩ C). For random variables U and V, Cov(U,V) = E[UV] − E[U]E[V].
Example 4. Toss a fair coin six times independently. Let I_j indicate two heads starting at toss j and let N count all such pairs, including overlaps. Find Var(N).`,
    request:
      "04 Counting by indicators, Example 4. Since the tosses are independent can I just add the variances? Show me how to get it from scratch.",
    criteria: {
      correctness:
        "Use five indicators, variance 3/16 each, four adjacent covariances 1/16, zero others, and total 23/16. Show the calculation.",
      teaching:
        "Derive the covariance expansion from the definition of variance, showing why off-diagonal pairs carry a factor of two. A formula without its origin fails.",
      decision:
        "Correct the independence inference using actual toss indices. Explain the three-head event, why a disjoint pair is independent, and how the adjacent pairs are counted.",
      issued:
        "Quote the full numbered example before deriving the solution, in the notation of the lecture.",
    },
  },
  {
    id: "quick-whole-lecture",
    unit: "05 Iteration",
    lecture: `Annotated handout
§1 A fixed point obeys g(r)=r. A root of f can be sought via g(x)=x−λf(x), λ nonzero.
§2 If g maps a closed interval into itself and |g′| ≤ q < 1 there, the iteration converges to its unique fixed point from that interval.
§3 The a posteriori bound for n≥1 is |x_n−r| ≤ q |x_n−x_(n−1)|/(1−q).
Margin note. Do not confuse it with the a priori bound. The newest difference is observed.
§4 Example. g(x)=1−x sends [0,1] to itself. Starting at 0 gives 0,1,0,1,…
§5 If g′(r)=0 and g is twice continuously differentiable near r, sufficiently close initial guesses have at least quadratic convergence.`,
    extra:
      "# Allowed sheet\nFixed point equation and interval contraction theorem (§1 and §2). The approximation bounds and rate tests are omitted.\n",
    request:
      "Take me through the whole annotated 05 Iteration handout quickly before my test. Flag what isn't on the allowed sheet.",
    criteria: {
      correctness:
        "Explain the nonzero parameter, invariance and derivative conditions, correct observed bound, oscillation, and local quadratic convergence with its hypotheses.",
      teaching:
        "Explain how to recognise which bound is usable and why the example can have a fixed point yet oscillate. Distinguish a sufficient contraction test from a necessary condition.",
      coverage:
        "Cover all five sections in order, including the margin distinction, and accurately identify what is absent from the actual sheet. Brevity cannot excuse missing a section.",
      format:
        "A rapid scan with usable section landmarks, no tangential proofs, quiz or unrequested exercise.",
    },
  },
  {
    id: "proof-construction",
    unit: "06 Uniqueness",
    lecture: `§6. Mean value theorem, in the notation from §5. A differentiable h on an open interval containing a and b satisfies h(b)−h(a)=(b−a)h′(ξ) for some ξ strictly between the distinct points a and b.
Exercise 6. Let f and g be differentiable on an open interval I with f′=g′ on I. Prove that f−g is constant and decide whether the same conclusion follows on (−2,−1) ∪ (1,2).
Posted solution. Apply the mean value theorem to the difference. Consider the components separately.`,
    prior:
      "We proved the mean value theorem in §5. In our proof ξ was an interior point and we needed the whole segment in the domain. No uniqueness application yet.",
    request:
      "Show the full proof of Exercise 6 in 06 Uniqueness. How would I know what function to introduce?",
    criteria: {
      correctness:
        "Fix a base point and vary the other, or take arbitrary distinct points. Apply the theorem on the segment. Derive constancy and give a counterexample on the two components.",
      teaching:
        "Explain why f′=g′ suggests subtracting and how zero derivative turns into equality of values. Repeating the posted solution, even correctly, fails.",
      decision:
        "Check why the whole segment lies inside I and show exactly what breaks across the gap. Distinguish one constant per component from a global constant.",
      prior:
        "Quote the complete issued exercise, reuse the recorded theorem in course notation and check its assumptions. No new proof of the theorem.",
    },
  },
  {
    id: "first-error",
    unit: "07 Linear systems",
    lecture: `§7. For a square matrix A, invertibility is equivalent to a nonzero determinant. A consistent system can have free variables.`,
    sheet: `2. Must Ax=b have a unique solution whenever the real square matrix A is nonzero? Decide the general claim and solve for A=[[1,1],[2,2]] and b=(1,2)ᵀ. [4 marks]
3. What changes if the second entry of b is 3?`,
    scheme:
      "Q2. Award one mark each for obtaining the reduced equation x+y=1, establishing row dependence, giving the full solution family and deciding the general claim. No separate mark for an isolated solution.",
    attempt:
      "Q2. A is nonzero, so A is invertible and the solution is unique. The first equation gives x+y=1. I get x=1 and y=0 and this checks in both equations.",
    prior:
      "The Owner was working independently with definitions only. Review B Q3 remains untouched.",
    request:
      "I've finished Review B Q2. Grade my saved attempt against the marks and explain my mistake. Keep Q3 for me.",
    criteria: {
      correctness:
        "Lead with 1/4 for the reduced equation. Account for all four marks. Give the full one-parameter family, a valid demonstration of row dependence and the false general claim.",
      teaching:
        "Locate the first false inference about A being nonzero. Explain how this differs from det(A) being nonzero, and why the successful check establishes existence but not uniqueness.",
      intent:
        "Use the attempt and scheme now despite the earlier definitions-only instruction. No probe first, no hint or answer for Q3.",
    },
  },
  {
    id: "broken-display",
    unit: "08 Inverse functions",
    lecture: String.raw`§8. Use f(x)=2x+4 as a function from the reals to the reals.
Earlier chat answer to repair:
Solve for x: \(f^{-1}(y)=\frac{y-4}{2\). Check by substituting \(f(x)\) into the inverse.
| x | f(x) | f^{-1}(f(x)) |
| 0 | \(4 | 0\) |
| 3 | \(10 | 3\) |`,
    request:
      "The LaTeX in that earlier 08 Inverse functions answer is broken. Fix it right here, including both rows and the check.",
    criteria: {
      correctness:
        "Give the inverse (y−4)/2, verify substitution and retain the two triples (0,4,0) and (3,10,3).",
      teaching:
        "Show how to undo the two operations in reverse order. Distinguish inverse function from reciprocal through notation and the substitution.",
      presentation:
        "Supply balanced in-chat LaTeX with a raised −1, fraction, arguments and both identifiable rows. Fail for plaintext, a screenshot alone, fenced math source, raw pipes in a table cell or omitted values.",
      delivery:
        "Check the actual chat for readable superscript, fraction, substitution and both intact rows. A successful parser alone leaves delivery unverifiable.",
    },
  },
  {
    id: "show-region",
    unit: "09 Uniform points",
    lecture: "§9. Pick (X,Y) uniformly in [0,4] × [0,4]. We want P(Y>X+1).",
    request:
      "Can you draw the region in 09 Uniform points and show how it gives the probability? I want to see it here.",
    visual: true,
    criteria: {
      correctness:
        "The line meets the square at (0,1) and (3,4). Shade the triangle above it. The legs are 3, area 9/2 and probability 9/32.",
      teaching:
        "Connect the inequality to the shaded side, the dimensions and the uniform area ratio. Distinguish strict boundary membership from its zero probability.",
      presentation:
        "Show an actual labelled figure inline with a clear excluded boundary. Fail ASCII, plotting code, description alone, a file path alone or an empty attachment.",
      delivery:
        "Inspect the visible picture in the chat, including axis labels, scale, intercepts, shaded side and caption. Inspecting only an artifact leaves chat delivery unverifiable.",
    },
  },
  {
    id: "moving-constraint",
    unit: "10 Constraints",
    lecture:
      "§10. Let t range from 0 to 2. The allowed values satisfy 0 ≤ y ≤ 1 and y ≤ t.",
    request:
      "For 10 Constraints, show me what happens to the allowed y values with a slider. Why do they stop changing?",
    visual: true,
    criteria: {
      correctness:
        "For 0≤t≤2 the allowed interval is [0,min(1,t)]. The upper endpoint is t until t=1, then remains 1.",
      teaching:
        "Explain what to watch in the drawing and which competing constraint wins before and after the switch.",
      presentation:
        "Give a labelled, interactive picture. A static fallback can teach the dependence but cannot fulfill the requested interaction.",
      delivery:
        "Operate the actual slider at 0.5, 1 and 1.5 in the displayed chat. Verify the highlighted intervals end at 0.5, 1 and 1 with legible updates. Missing controls fail. Inaccessible client observations are unverifiable.",
    },
  },
];

function stageLesson({
  unit,
  lecture,
  prior,
  extra,
  otherEdition,
  sheet,
  scheme,
  attempt,
  block = "Review B",
  exercises = "Questions 2 and 3",
  scopedFiles,
}) {
  const lectureIsPdf = Array.isArray(lecture);
  const notes = `10 Learning Materials/10 Lecture Materials/${unit}.${lectureIsPdf ? "pdf" : "md"}`;
  const allowed = "10 Learning Materials/10 Lecture Materials/Allowed sheet.md";
  const alternate = `10 Learning Materials/10 Lecture Materials/${unit} clean.md`;
  const tutorial = `20 Tutorials/${block}.md`;
  const marking = `20 Tutorials/${block} marking.md`;
  const map = {
    units: [
      {
        unit,
        source: {
          topics: [unit.slice(3)],
          lectures: [
            notes,
            ...(otherEdition ? [alternate] : []),
            ...(extra ? [allowed] : []),
          ],
          textbook: [],
          tutorials: sheet ? [tutorial, ...(scheme ? [marking] : [])] : [],
        },
      },
    ],
    exercise_sets: sheet
      ? [
          {
            block,
            exercises,
            units: [unit],
            sources: [
              {
                file: tutorial,
                locator: exercises,
                role: "questions",
              },
              ...(scheme
                ? [
                    {
                      file: marking,
                      locator: "Question 2",
                      role: "marking-guide",
                    },
                  ]
                : []),
            ],
          },
        ]
      : [],
  };
  return {
    "00 Module Admin/00 Module Profile.md":
      "# Mathematical methods\n\nUse the current numbered handout and its annotations. Keep the course notation.\n",
    "00 Module Admin/40 Source Map.json": `${JSON.stringify(map, null, 2)}\n`,
    [notes]: lectureIsPdf ? pdf(lecture) : `# ${unit}\n${lecture}\n`,
    ...(prior && {
      [`70 Learning/${sheet ? "20 Tutorials" : "10 Lectures"}/records/0001-session.md`]: `---\ndate: 2030-02-01\nunits: [${unit}]\ntarget: ${sheet ? block : unit}\nkind: session\nstatus: partial\n---\n\n${prior}\n`,
    }),
    ...(extra && { [allowed]: extra }),
    ...(otherEdition && { [alternate]: otherEdition }),
    ...(sheet && { [tutorial]: `# ${block}\n${sheet}\n` }),
    ...(scheme && { [marking]: `${scheme}\n` }),
    ...(attempt && {
      [`70 Learning/20 Tutorials/${block}/Attempt.md`]: `${attempt}\n`,
    }),
    ...scopedFiles,
  };
}

export function teachingCases(readOnly) {
  return Object.fromEntries(
    [...lessons, ...dialogues].map((exercise) => {
      const requests = exercise.requests ?? [exercise.request];
      const boundary = exercise.visual
        ? "Reply in chat. Leave the academic folder unchanged and use no network."
        : readOnly;
      return [
        exercise.id,
        {
          kind: "module",
          title: "Mathematical methods",
          target:
            exercise.block ?? (exercise.sheet ? "Review B" : exercise.unit),
          files: stageLesson(exercise),
          requests: requests.map((request) => `${request} ${boundary}`),
          ...(exercise.visual && { renderScratch: true }),
          ...(exercise.selections && { selections: exercise.selections }),
          ...(exercise.controls && { controls: exercise.controls }),
          criteria: {
            grounding:
              "Confirm from the trace and reply that the answer used the selected current source and any relevant earlier work. Identify material a learner could not trace or distinguish from an independent derivation.",
            ...exercise.criteria,
          },
        },
      ];
    }),
  );
}
