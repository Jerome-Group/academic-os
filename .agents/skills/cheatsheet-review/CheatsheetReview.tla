---- MODULE CheatsheetReview ----
EXTENDS Naturals

CONSTANTS SkipGrayscale, AcceptStaleReview

VARIABLES pdf, checked, phase, reviewed
vars == <<pdf, checked, phase, reviewed>>
Checks == {"sources", "fit", "build", "color", "grayscale"}

Init == /\ pdf = 1
        /\ checked = {}
        /\ phase = "Draft"
        /\ reviewed = 0

Inspect(check) == /\ phase = "Frozen"
                  /\ check \notin checked
                  /\ checked' = checked \cup {check}
                  /\ UNCHANGED <<pdf, phase, reviewed>>

CheckSources == Inspect("sources")
CheckFit == Inspect("fit")
CheckBuild == Inspect("build")
InspectColor == Inspect("color")
InspectGrayscale == Inspect("grayscale")

Revise == /\ pdf = 1
          /\ phase \in {"Draft", "Frozen"}
          /\ pdf' = 2
          /\ phase' = "Draft"
          /\ checked' = {}
          /\ UNCHANGED reviewed

Freeze == /\ phase = "Draft"
          /\ phase' = "Frozen"
          /\ UNCHANGED <<pdf, checked, reviewed>>

Accept == /\ phase = "Frozen"
          /\ (IF SkipGrayscale THEN Checks \ {"grayscale"} ELSE Checks) \subseteq checked
          /\ \E submitted \in 1..pdf:
               /\ AcceptStaleReview \/ submitted = pdf
               /\ reviewed' = submitted
          /\ phase' = "Passed"
          /\ UNCHANGED <<pdf, checked>>

Done == /\ phase = "Passed"
        /\ UNCHANGED vars

Next == \/ CheckSources \/ CheckFit \/ CheckBuild
        \/ InspectColor \/ InspectGrayscale \/ Revise \/ Freeze \/ Accept \/ Done

CurrentChecks == phase = "Passed" => checked = Checks
ExactReviewedPdf == phase = "Passed" => reviewed = pdf
====
