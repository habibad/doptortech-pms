import type { ShiftHandoverNote } from "./types";

export const SHIFT_HANDOVER_NOTES: ShiftHandoverNote[] = [
  {
    id: "hnd-001",
    handoverCode: "HND-2026-001",
    projectId: "prj-nova",
    outgoingEmployeeId: "emp-sarah",
    incomingEmployeeId: "emp-nabila",
    relatedInteractionId: "int-501",
    lastCommunication:
      "Zoom alignment call with Dr. Elena Vance on Dec 7 regarding Milestone 2 staging demo.",
    conversationStatus: "Positive — client satisfied with clinician drawer speed; awaiting SSO metadata.",
    latestRequirements:
      "Clinic filter dropdown requested on M3 CSV compliance export modal (approved inside M3).",
    pendingActions:
      "Follow up with IT Compliance Lead Marcus Sterling if SSO XML is not received by Dec 10.",
    importantNotes: "Do not schedule UAT cutover until Marcus confirms test clinic accounts.",
    nextFollowUpAt: "2026-12-10",
    handoverAt: "2026-12-07T18:00:00Z",
    acknowledgedAt: "2026-12-08T03:15:00Z",
    acknowledgementStatus: "Acknowledged",
  },
  {
    id: "hnd-002",
    handoverCode: "HND-2026-002",
    projectId: "prj-meridian",
    outgoingEmployeeId: "emp-sarah",
    incomingEmployeeId: "emp-nabila",
    relatedInteractionId: "int-502",
    lastCommunication:
      "Slack thread with Daniel Mercer on Dec 7 requesting renewed EDI sandbox TLS certificate.",
    conversationStatus: "Waiting on Client IT — urgent dependency blocking TSK-104.",
    latestRequirements: "No scope changes; client holiday freight freeze starts Dec 18.",
    pendingActions:
      "Check Slack #meridian-dispatch at start of morning shift; forward .pem cert to PM Tanvir Ahmed immediately.",
    importantNotes: "High priority — delivery deadline is Dec 16.",
    nextFollowUpAt: "2026-12-09",
    handoverAt: "2026-12-07T18:15:00Z",
    acknowledgementStatus: "Pending",
  },
  {
    id: "hnd-003",
    handoverCode: "HND-2026-003",
    projectId: "prj-kestrel",
    outgoingEmployeeId: "emp-nabila",
    incomingEmployeeId: "emp-sarah",
    relatedInteractionId: "int-503",
    lastCommunication: "Email review feedback from Rachel Tan on Dec 6 for Board Reporting Pack.",
    conversationStatus: "Active Client Review — minor formatting tweak requested.",
    latestRequirements: "Add 4-decimal FX disclaimer footer on PDF pages.",
    pendingActions: "Send updated staging PDF link to Rachel by Dec 11 for Dec 19 board prep.",
    importantNotes: "Coordinate with Lead Developer Fahim Rahman before emailing client.",
    nextFollowUpAt: "2026-12-11",
    handoverAt: "2026-12-06T17:45:00Z",
    acknowledgedAt: "2026-12-07T04:10:00Z",
    acknowledgementStatus: "Acknowledged",
  },
];

export function getHandoverById(id: string): ShiftHandoverNote | undefined {
  return SHIFT_HANDOVER_NOTES.find((note) => note.id === id);
}
