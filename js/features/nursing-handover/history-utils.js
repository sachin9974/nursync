export function filterHandoverHistory({
  handovers,
  search = "",
  from = "",
  to = "",
  status = "All statuses",
  selectedStaffId = "",
  staffLabels,
  patientLabels
}) {
  const query = String(search || "").trim().toLowerCase();
  return (handovers || []).filter(item => {
    const ward = Array.isArray(item.ward) ? item.ward[0] : item.ward;
    const outgoing = staffLabels.get(item.outgoing_staff_id) || "";
    const incoming = staffLabels.get(item.incoming_staff_id) || "";
    const haystack = [
      item.id,
      item.handover_date,
      ward?.ward_name,
      patientLabels.get(item.id) || "",
      outgoing,
      incoming
    ].join(" ").toLowerCase();
    const staffMatch = !selectedStaffId
      || item.outgoing_staff_id === selectedStaffId
      || item.incoming_staff_id === selectedStaffId;
    return (!query || haystack.includes(query))
      && staffMatch
      && (!from || item.handover_date >= from)
      && (!to || item.handover_date <= to)
      && (status === "All statuses" || item.status === status.toLowerCase().replaceAll(" ", "_"));
  });
}

export function selectVisibleHandoverEvents(events, visibleHandovers) {
  const visibleIds = new Set((visibleHandovers || []).map(item => item.id));
  return (events || []).filter(event => visibleIds.has(event.handover_id));
}

export function getAnsweredClarificationIds(events) {
  return new Set((events || [])
    .filter(event => event.event_type === "clarification_response")
    .map(event => event.event_data?.reply_to)
    .filter(Boolean));
}


export function getClarificationState(events) {
  const rows = events || [];
  const requests = rows.filter(item => item.event_type === "clarification_requested");
  const replies = rows.filter(item => item.event_type === "clarification_response");
  const respondedIds = new Set(replies.map(item => item.event_data?.reply_to).filter(Boolean));
  return {
    requests,
    replies,
    respondedIds,
    pendingRequests: requests.filter(item => !respondedIds.has(item.id))
  };
}

export function buildHandoverAuditViewModel(events, handovers, staffContext) {
  const answeredIds = getAnsweredClarificationIds(events);
  const handoverById = new Map((Array.isArray(handovers) ? handovers : []).map(item => [item.id, item]));
  return (Array.isArray(events) ? events : []).map(event => {
    const parentHandover = handoverById.get(event.handover_id) || null;
    return {
      event,
      parentHandover,
      canReply: Boolean(
        staffContext
        && event.event_type === "clarification_requested"
        && !answeredIds.has(event.id)
        && parentHandover?.outgoing_staff_id === staffContext.id
      )
    };
  });
}

export function buildHandoverHistoryLookups(staffRows, patientRows) {
  const staffLabels = new Map((Array.isArray(staffRows) ? staffRows : []).map(staff => [
    staff.id,
    [staff.full_name, staff.permanent_employee_id, staff.employee_id, staff.temp_employee_id, staff.employment_status]
      .filter(Boolean).join(" · ")
  ]));
  const patientLabels = new Map();
  (Array.isArray(patientRows) ? patientRows : []).forEach(row => {
    const snapshot = row.patient_snapshot || {};
    const label = [snapshot.patient_name, snapshot.patient_number, snapshot.bed_number]
      .filter(Boolean).join(" · ");
    if (label) {
      patientLabels.set(row.handover_id, [patientLabels.get(row.handover_id), label].filter(Boolean).join(" | "));
    }
  });
  return { staffLabels, patientLabels };
}
