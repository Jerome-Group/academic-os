export class FinishProblem extends Error {
  constructor(
    readonly outcome: "pending" | "conflict",
    readonly code: string,
    readonly next: string,
    readonly replacementObservation?: string,
  ) {
    super(next);
  }
}
