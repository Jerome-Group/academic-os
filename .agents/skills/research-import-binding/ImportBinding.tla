---- MODULE ImportBinding ----
CONSTANTS IgnoreCitation, IgnoreBinding, IgnoreClosingKind, IgnoreClosingDigest
VARIABLES phase, opening, closing, agreement, mirror, citation
vars == <<phase, opening, closing, agreement, mirror, citation>>

Init ==
  /\ phase = "Pending"
  /\ opening = "Unobserved"
  /\ closing = "Unobserved"
  /\ agreement = "Unobserved"
  /\ mirror = "Unobserved"
  /\ citation = "Unchecked"

ReadDefinition ==
  /\ phase = "Pending"
  /\ opening' \in {"Missing", "Invalid", "Nonordinary", "Valid"}
  /\ phase' = IF opening' = "Valid" THEN "Reading" ELSE "Refused"
  /\ UNCHANGED <<closing, agreement, mirror, citation>>

ReadControls ==
  /\ phase = "Reading"
  /\ phase' = "Checking"
  /\ UNCHANGED <<opening, closing, agreement, mirror, citation>>

RecheckDefinition ==
  /\ phase = "Checking"
  /\ closing' \in {"Missing", "Invalid", "NonordinarySameBytes", "Changed", "Same"}
  /\ phase' = IF closing' = "Same"
                \/ (IgnoreClosingKind /\ closing' = "NonordinarySameBytes")
                \/ (IgnoreClosingDigest /\ closing' = "Changed")
              THEN "Auditing" ELSE "Refused"
  /\ UNCHANGED <<opening, agreement, mirror, citation>>

ClassifyRoot ==
  /\ phase = "Auditing"
  /\ mirror' \in {"Absent", "Directory", "File", "Symlink", "Other"}
  /\ phase' = CASE mirror' = "Absent" -> "Clear"
                [] mirror' = "Directory" -> "Decision"
                [] OTHER -> "Failed"
  /\ UNCHANGED <<opening, closing, agreement, citation>>

ResolveOwner ==
  /\ phase = "Pending"
  /\ agreement' \in {"Matches", "WrongCourse", "Unbound", "WrongProject"}
  /\ phase' = IF agreement' = "Matches"
                \/ (IgnoreBinding /\ agreement' \in {"WrongCourse", "Unbound"})
              THEN "Routed" ELSE "RouteRefused"
  /\ UNCHANGED <<opening, closing, mirror, citation>>

ReviewEdition ==
  /\ phase = "Routed"
  /\ citation' \in {"Verified","Ambiguous","Edited"}
  /\ phase' = IF citation' = "Verified" \/ (IgnoreCitation /\ citation' = "Ambiguous")
              THEN "Copy" ELSE "Held"
  /\ UNCHANGED <<opening,closing,agreement,mirror>>

StageCopy ==
  /\ phase = "Copy"
  /\ phase' \in {"Interrupted","Registered"}
  /\ UNCHANGED <<opening,closing,agreement,mirror,citation>>

Recover ==
  /\ phase = "Interrupted"
  /\ phase' \in {"Registered","Held"}
  /\ UNCHANGED <<opening,closing,agreement,mirror,citation>>

RegisteredRequiresReceipt ==
  phase \in {"Copy","Interrupted","Registered"} => citation = "Verified"

Done == phase \in {"Clear", "Decision", "Failed", "Refused", "Held", "Registered", "RouteRefused"} /\ UNCHANGED vars
Next == ReadDefinition \/ ReadControls \/ RecheckDefinition \/ ClassifyRoot \/ ResolveOwner \/ ReviewEdition \/ StageCopy \/ Recover \/ Done

ControlsRequireCanonicalDefinition ==
  phase \in {"Auditing", "Clear", "Decision", "Failed"} => opening = "Valid"
ReturnedControlsRequireStableAuthority ==
  phase \in {"Auditing", "Clear", "Decision", "Failed"} => closing = "Same"
ProjectMirrorRequiresClassification == mirror = "Directory" => phase = "Decision"
NonDirectoryMirrorFails ==
  mirror \in {"File", "Symlink", "Other"} => phase = "Failed"
RoutedCourseMatchesDefinition == phase = "Routed" => agreement = "Matches"
====
