---- MODULE ImportBinding ----
CONSTANTS IgnoreBinding, IgnoreClosingKind, IgnoreClosingDigest
VARIABLES phase, opening, closing, agreement, mirror
vars == <<phase, opening, closing, agreement, mirror>>

Init ==
  /\ phase = "Pending"
  /\ opening = "Unobserved"
  /\ closing = "Unobserved"
  /\ agreement = "Unobserved"
  /\ mirror = "Unobserved"

ReadDefinition ==
  /\ phase = "Pending"
  /\ opening' \in {"Missing", "Invalid", "Nonordinary", "Valid"}
  /\ phase' = IF opening' = "Valid" THEN "Reading" ELSE "Refused"
  /\ UNCHANGED <<closing, agreement, mirror>>

ReadControls ==
  /\ phase = "Reading"
  /\ phase' = "Checking"
  /\ UNCHANGED <<opening, closing, agreement, mirror>>

RecheckDefinition ==
  /\ phase = "Checking"
  /\ closing' \in {"Missing", "Invalid", "NonordinarySameBytes", "Changed", "Same"}
  /\ phase' = IF closing' = "Same"
                \/ (IgnoreClosingKind /\ closing' = "NonordinarySameBytes")
                \/ (IgnoreClosingDigest /\ closing' = "Changed")
              THEN "Auditing" ELSE "Refused"
  /\ UNCHANGED <<opening, agreement, mirror>>

ClassifyRoot ==
  /\ phase = "Auditing"
  /\ mirror' \in {"Absent", "Directory", "File", "Symlink", "Other"}
  /\ phase' = CASE mirror' = "Absent" -> "Clear"
                [] mirror' = "Directory" -> "Decision"
                [] OTHER -> "Failed"
  /\ UNCHANGED <<opening, closing, agreement>>

ResolveOwner ==
  /\ phase = "Pending"
  /\ agreement' \in {"Matches", "WrongCourse", "Unbound", "WrongProject"}
  /\ phase' = IF agreement' = "Matches"
                \/ (IgnoreBinding /\ agreement' \in {"WrongCourse", "Unbound"})
              THEN "Routed" ELSE "RouteRefused"
  /\ UNCHANGED <<opening, closing, mirror>>

Done == phase \in {"Clear", "Decision", "Failed", "Refused", "Routed", "RouteRefused"} /\ UNCHANGED vars
Next == ReadDefinition \/ ReadControls \/ RecheckDefinition \/ ClassifyRoot \/ ResolveOwner \/ Done

ControlsRequireCanonicalDefinition ==
  phase \in {"Auditing", "Clear", "Decision", "Failed"} => opening = "Valid"
ReturnedControlsRequireStableAuthority ==
  phase \in {"Auditing", "Clear", "Decision", "Failed"} => closing = "Same"
ProjectMirrorRequiresClassification == mirror = "Directory" => phase = "Decision"
NonDirectoryMirrorFails ==
  mirror \in {"File", "Symlink", "Other"} => phase = "Failed"
RoutedCourseMatchesDefinition == phase = "Routed" => agreement = "Matches"
====
