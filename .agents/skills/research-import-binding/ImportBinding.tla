---- MODULE ImportBinding ----
CONSTANTS IgnoreDefinition, IgnoreKind
VARIABLES phase, definition, mirror, admitted
state == <<phase, definition, mirror, admitted>>

Init ==
  /\ phase = "Pending"
  /\ definition = "Unknown"
  /\ mirror = "Unknown"
  /\ admitted = FALSE

ReadDefinition ==
  /\ phase = "Pending"
  /\ definition' \in {"Unbound", "Bound", "Malformed", "WrongProject", "LegacyBound", "MisplacedBound"}
  /\ phase' = "Declared"
  /\ UNCHANGED <<mirror, admitted>>

ObserveMirror ==
  /\ phase = "Declared"
  /\ mirror' \in {"Absent", "Directory", "File", "Symlink"}
  /\ phase' = "Observed"
  /\ UNCHANGED <<definition, admitted>>

Allowed ==
  mirror = "Absent" \/
  ((definition = "Bound" \/ IgnoreDefinition) /\
    (mirror = "Directory" \/ IgnoreKind))

Settle ==
  /\ phase = "Observed"
  /\ admitted' = Allowed
  /\ phase' = "Settled"
  /\ UNCHANGED <<definition, mirror>>

Done == phase = "Settled" /\ UNCHANGED state
Next == ReadDefinition \/ ObserveMirror \/ Settle \/ Done

MirrorRequiresBinding == admitted /\ mirror # "Absent" => definition = "Bound"
MirrorRequiresDirectory == admitted /\ mirror # "Absent" => mirror = "Directory"
====
