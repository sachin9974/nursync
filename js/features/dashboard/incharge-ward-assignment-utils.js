// Compute the minimal set of active-state changes for a Ward Incharge assignment save.
export function buildInchargeWardAssignmentChanges(existingRows, selectedWardIds) {
  const activeIds = new Set((Array.isArray(existingRows) ? existingRows : [])
    .filter(row => row && row.ward_id && row.is_active === true)
    .map(row => String(row.ward_id)));
  const selectedIds = [...new Set((Array.isArray(selectedWardIds) ? selectedWardIds : [])
    .filter(id => id !== null && id !== undefined && String(id).trim())
    .map(id => String(id)))];
  const selectedSet = new Set(selectedIds);

  return {
    toActivate: selectedIds.filter(id => !activeIds.has(id)),
    toDeactivate: [...activeIds].filter(id => !selectedSet.has(id))
  };
}
