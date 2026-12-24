export async function writeAudit(client, { hospitalId, actorId, action, entityType, entityId = null, metadata = {} }) {
  await client.query(
    `INSERT INTO audit_events (hospital_id, actor_user_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [hospitalId, actorId, action, entityType, entityId, JSON.stringify(metadata)]
  );
}
