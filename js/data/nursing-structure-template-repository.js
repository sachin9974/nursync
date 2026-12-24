export async function insertNursingStructureTemplateRows({ supabase, table, rows, returning }) {
  if (!rows.length) return [];
  const { data, error } = await supabase.from(table).insert(rows).select(returning);
  if (error) throw error;
  return data || [];
}

export async function linkNursingStructureTemplateWardRoom({ supabase, hospitalId, roomId, wardId }) {
  const { error } = await supabase.from("nursing_rooms")
    .update({ ward_id: wardId })
    .eq("id", roomId)
    .eq("hospital_id", hospitalId);
  if (error) throw error;
}

export async function insertNursingStructureTemplateBeds({ supabase, rows }) {
  if (!rows.length) return 0;
  const { error } = await supabase.from("nursing_beds").insert(rows);
  if (error) throw error;
  return rows.length;
}
