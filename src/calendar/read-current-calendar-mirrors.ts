import { OperationalError } from "../operational-error.js";
import { hasCalendarRefreshBinding } from "./calendar-refresh-query.js";
import type {
  OwnedCalendarMirror,
  OwnedCalendarMirrorStore,
  OwnedCalendarWorkspace,
} from "./types.js";
import { OWNED_CALENDAR_ROLES } from "./types.js";

export async function readCurrentCalendarMirrors(
  mirrorStore: OwnedCalendarMirrorStore,
  workspace: OwnedCalendarWorkspace,
): Promise<OwnedCalendarMirror[]> {
  const mirrors: OwnedCalendarMirror[] = [];
  for (const role of OWNED_CALENDAR_ROLES) {
    const mirror = await mirrorStore.read(role);
    if (
      mirror === undefined ||
      mirror.freshness !== "fresh" ||
      !hasCalendarRefreshBinding(mirror, {
        calendarId: workspace.ownedCalendarIds[role],
        managementHorizon: workspace.managementHorizon,
      }) ||
      typeof mirror.syncToken !== "string" ||
      typeof mirror.lastSuccessfulRefresh !== "string"
    ) {
      throw new OperationalError(
        "operational-failure",
        `Calendar Refresh must succeed for ${role} before preparing a Proposal.`,
      );
    }
    mirrors.push(mirror);
  }
  return mirrors;
}
