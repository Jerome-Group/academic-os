---- MODULE ResearchSeedIntake ----
CONSTANT IgnoreDigestMismatch
VARIABLES phase, manifest, source, admitted
state == <<phase, manifest, source, admitted>>

Init ==
  /\ phase = "Pending"
  /\ manifest = "Unknown"
  /\ source = "Unknown"
  /\ admitted = FALSE

ReadManifest ==
  /\ phase = "Pending"
  /\ manifest' \in {"Ambiguous", "V1", "V2"}
  /\ phase' = "Parsed"
  /\ UNCHANGED <<source, admitted>>

ReadSource ==
  /\ phase = "Parsed"
  /\ manifest \in {"V1", "V2"}
  /\ source' \in {"Unavailable", "Changed", "Exact"}
  /\ phase' = "Observed"
  /\ UNCHANGED <<manifest, admitted>>

Admit ==
  /\ phase = "Observed"
  /\ (source = "Exact" \/ (IgnoreDigestMismatch /\ source = "Changed"))
  /\ admitted' = TRUE
  /\ phase' = "Settled"
  /\ UNCHANGED <<manifest, source>>

Refuse ==
  /\ ((phase = "Parsed" /\ manifest = "Ambiguous")
      \/ (phase = "Observed" /\ source \in {"Unavailable", "Changed"}))
  /\ phase' = "Settled"
  /\ UNCHANGED <<manifest, source, admitted>>

Done == phase = "Settled" /\ UNCHANGED state
Next == ReadManifest \/ ReadSource \/ Admit \/ Refuse \/ Done

AdmissionRequiresExactSource == admitted => source = "Exact"
AdmissionRequiresUniquePolicy == admitted => manifest \in {"V1", "V2"}
====
