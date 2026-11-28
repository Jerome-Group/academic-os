--------------------------- MODULE Recovery ---------------------------
EXTENDS Naturals
CONSTANT Broken
VARIABLES phase, digest, task, originalDigest, originalTask
vars == <<phase, digest, task, originalDigest, originalTask>>
Init == /\ phase = "empty" /\ digest = 0 /\ task = 0
        /\ originalDigest = 0 /\ originalTask = 0
Prepare == /\ phase = "empty"
           /\ \E d \in 1..2: /\ digest' = d /\ originalDigest' = d
           /\ phase' = "prepared" /\ UNCHANGED <<task, originalTask>>
Allowed(p) == CASE p = "prepared" -> {"prepared", "uncertain", "verified", "rejected"}
               [] p = "uncertain" -> {"uncertain", "verified", "rejected"}
               [] p = "verified" -> {"verified", "applied"}
               [] p = "applied" -> {"applied"}
               [] p = "rejected" -> {"rejected"}
Write == /\ phase # "empty"
         /\ \E p \in Allowed(phase), d \in 1..2, t \in 0..2:
             /\ (p \in {"verified", "applied"} => t # 0)
             /\ (Broken \/ (d = digest /\ (task = 0 \/ task = t)))
             /\ phase' = p /\ digest' = d /\ task' = t
             /\ originalTask' = IF originalTask = 0 THEN t ELSE originalTask
         /\ UNCHANGED originalDigest
Replay == UNCHANGED vars
Next == Prepare \/ Write \/ Replay
IdentityPreserved == /\ digest = originalDigest
                     /\ (originalTask # 0 => task = originalTask)
Spec == Init /\ [][Next]_vars
=============================================================================
