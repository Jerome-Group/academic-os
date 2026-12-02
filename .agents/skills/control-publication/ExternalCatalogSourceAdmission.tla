------------------- MODULE ExternalCatalogSourceAdmission -------------------
CONSTANTS IgnorePolicyPrefix, IgnoreCapturedScope
Roles == {"policy-plan", "policy", "acquisition-plan", "acquisition"}
VARIABLES owner, selected, prefix, planned, copied, escaped,
          scope, checked, badPolicy
vars == <<owner, selected, prefix, planned, copied, escaped,
          scope, checked, badPolicy>>

Init ==
  /\ owner = "free"
  /\ selected = FALSE
  /\ prefix = "exact"
  /\ planned = FALSE
  /\ copied = FALSE
  /\ escaped = FALSE
  /\ scope = "exact"
  /\ checked = FALSE
  /\ badPolicy = FALSE

Acquire ==
  /\ owner = "free"
  /\ owner' \in Roles
  /\ UNCHANGED <<selected, prefix, planned, copied, escaped,
                 scope, checked, badPolicy>>

Release ==
  /\ owner # "free"
  /\ owner' = "free"
  /\ checked' = FALSE
  /\ UNCHANGED <<selected, prefix, planned, copied, escaped, scope, badPolicy>>

CheckPolicyInputs ==
  /\ owner = "policy" /\ ~selected /\ scope = "exact" /\ ~checked
  /\ checked' = TRUE
  /\ UNCHANGED <<owner, selected, prefix, planned, copied, escaped, scope, badPolicy>>

ReplaceBetweenObservations ==
  /\ owner = "policy" /\ ~selected /\ scope = "exact" /\ checked
  /\ scope' = "replaced"
  /\ UNCHANGED <<owner, selected, prefix, planned, copied, escaped, checked, badPolicy>>

SelectPolicy ==
  /\ owner = "policy"
  /\ ~selected /\ checked
  /\ (scope = "exact" \/ IgnoreCapturedScope)
  /\ selected' = TRUE
  /\ badPolicy' = (scope # "exact")
  /\ UNCHANGED <<owner, prefix, planned, copied, escaped, scope, checked>>

PlanAcquisition ==
  /\ owner = "acquisition-plan"
  /\ selected
  /\ prefix = "exact"
  /\ planned' = TRUE
  /\ UNCHANGED <<owner, selected, prefix, copied, escaped, scope, checked, badPolicy>>

DriftPrefix ==
  /\ owner = "free"
  /\ selected
  /\ prefix = "exact"
  /\ prefix' = "stale"
  /\ UNCHANGED <<owner, selected, planned, copied, escaped, scope, checked, badPolicy>>

Admit ==
  /\ owner = "acquisition"
  /\ selected /\ planned /\ ~copied
  /\ (prefix = "exact" \/ IgnorePolicyPrefix)
  /\ copied' = TRUE
  /\ escaped' = (prefix # "exact")
  /\ UNCHANGED <<owner, selected, prefix, planned, scope, checked, badPolicy>>

Next == Acquire \/ Release \/ CheckPolicyInputs \/ ReplaceBetweenObservations \/
        SelectPolicy \/ PlanAcquisition \/ DriftPrefix \/ Admit

CopyFollowsPolicyAndPlan == copied => (selected /\ planned)
NoStalePrefixEffects == ~escaped
NoUnpinnedPolicyEffects == ~badPolicy
=============================================================================
