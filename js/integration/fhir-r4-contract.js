const FHIR_R4_VERSION = "4.0.1";
const RESOURCE_TYPES = new Set(["Patient", "Encounter", "Organization", "Location"]);
const ENCOUNTER_STATUSES = new Set([
  "planned", "arrived", "triaged", "in-progress", "onleave",
  "finished", "cancelled", "entered-in-error", "unknown"
]);
const EVENT_TYPES = new Set([
  "external.patient.created",
  "external.patient.updated",
  "external.encounter.admitted",
  "external.encounter.transferred",
  "external.encounter.discharged",
  "external.location.updated",
  "nursing.assignment.created",
  "nursing.assignment.changed",
  "nursing.assignment.closed",
  "nursing.handover.acknowledged"
]);

function fail(code, message) {
  return { valid: false, code, message };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasStableIdentifier(resource) {
  return Array.isArray(resource.identifier) &&
    resource.identifier.some((item) =>
      isRecord(item) &&
      typeof item.system === "string" && item.system.trim() &&
      typeof item.value === "string" && item.value.trim()
    );
}

/**
 * Validates the safe minimum contract for supported FHIR R4 resources.
 * Full StructureDefinition/profile validation must still run server-side.
 */
export function validateFhirR4Resource(resource, context = {}) {
  if (!isRecord(resource)) return fail("INVALID_RESOURCE", "FHIR resource must be a JSON object.");
  if (resource.fhirVersion && resource.fhirVersion !== FHIR_R4_VERSION) {
    return fail("UNSUPPORTED_FHIR_VERSION", "Only FHIR R4 (4.0.1) is supported.");
  }
  if (!RESOURCE_TYPES.has(resource.resourceType)) {
    return fail("UNSUPPORTED_RESOURCE_TYPE", "Resource type is outside the approved inbound allowlist.");
  }
  if (typeof resource.id !== "string" || !resource.id.trim()) {
    return fail("MISSING_RESOURCE_ID", "FHIR resource id is required.");
  }
  if (context.expectedType && resource.resourceType !== context.expectedType) {
    return fail("RESOURCE_TYPE_MISMATCH", "FHIR resource type does not match the expected type.");
  }
  if (typeof context.tenantId !== "string" || !context.tenantId.trim() ||
      typeof context.sourceTenantId !== "string" || !context.sourceTenantId.trim()) {
    return fail("MISSING_TRUSTED_TENANT", "Trusted source and destination tenant context is required.");
  }
  if (context.tenantId !== context.sourceTenantId) {
    return fail("CROSS_TENANT_RESOURCE", "FHIR source is not bound to the active hospital tenant.");
  }
  if (resource.resourceType === "Patient" && !hasStableIdentifier(resource)) {
    return fail("MISSING_PATIENT_IDENTIFIER", "Patient requires a hospital-approved system/value identifier.");
  }
  if (resource.resourceType === "Encounter") {
    if (!ENCOUNTER_STATUSES.has(resource.status)) {
      return fail("INVALID_ENCOUNTER_STATUS", "Encounter status is not a supported FHIR R4 status.");
    }
    if (!isRecord(resource.subject) || typeof resource.subject.reference !== "string" ||
        !/^Patient\/[^/]+$/.test(resource.subject.reference)) {
      return fail("INVALID_ENCOUNTER_SUBJECT", "Encounter must reference a Patient resource.");
    }
  }
  if (resource.resourceType === "Location" && resource.status !== undefined && !["active", "suspended", "inactive"].includes(resource.status)) {
    return fail("INVALID_LOCATION_STATUS", "Location status, when supplied, must be a valid FHIR R4 code.");
  }
  return { valid: true, code: "VALID", resourceType: resource.resourceType, resourceId: resource.id };
}

/**
 * Creates a minimal event envelope. Tenant identity is always server-derived.
 * Clinical payloads and patient identifiers are deliberately excluded.
 */
export function createIntegrationEvent(input, trustedContext) {
  if (!isRecord(input) || !isRecord(trustedContext)) {
    throw new TypeError("Event input and trusted context must be objects.");
  }
  if (!EVENT_TYPES.has(input.eventType)) throw new TypeError("Event type is not allowlisted.");
  if (typeof trustedContext.tenantId !== "string" || !trustedContext.tenantId.trim()) {
    throw new TypeError("Trusted tenant identity is required.");
  }
  if (typeof input.eventId !== "string" || !input.eventId.trim()) {
    throw new TypeError("A stable eventId is required.");
  }
  if (!Number.isInteger(input.schemaVersion) || input.schemaVersion < 1) {
    throw new TypeError("A positive integer schemaVersion is required.");
  }
  if (!Number.isInteger(input.aggregateVersion) || input.aggregateVersion < 1) {
    throw new TypeError("A positive integer aggregateVersion is required.");
  }
  if (typeof input.aggregateId !== "string" || !input.aggregateId.trim()) {
    throw new TypeError("aggregateId is required.");
  }
  if (typeof input.sourceSystem !== "string" || !input.sourceSystem.trim()) {
    throw new TypeError("sourceSystem is required.");
  }
  const occurredAt = new Date(input.occurredAt);
  if (!Number.isFinite(occurredAt.getTime())) throw new TypeError("occurredAt must be a valid timestamp.");
  return Object.freeze({
    eventId: input.eventId,
    eventType: input.eventType,
    schemaVersion: input.schemaVersion,
    tenantId: trustedContext.tenantId,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    aggregateVersion: input.aggregateVersion,
    occurredAt: occurredAt.toISOString(),
    receivedAt: new Date(trustedContext.receivedAt ?? Date.now()).toISOString(),
    correlationId: input.correlationId ?? input.eventId,
    causationId: input.causationId ?? null,
    sourceSystem: input.sourceSystem,
    payloadRef: input.payloadRef ?? null
  });
}

export function createIdempotencyKey({ tenantId, sourceSystem, resourceType, resourceId, version }) {
  for (const [name, value] of Object.entries({ tenantId, sourceSystem, resourceType, resourceId, version })) {
    if (typeof value !== "string" || !value.trim()) {
      throw new TypeError(`${name} is required for an idempotency key.`);
    }
  }
  return [tenantId, sourceSystem, resourceType, resourceId, version]
    .map((part) => encodeURIComponent(part))
    .join(":");
}

export const FHIR_R4_CONTRACT = Object.freeze({
  version: FHIR_R4_VERSION,
  inboundResourceTypes: Object.freeze([...RESOURCE_TYPES]),
  eventTypes: Object.freeze([...EVENT_TYPES])
});
