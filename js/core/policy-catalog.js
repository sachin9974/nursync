/**
 * NurSync declarative policy catalog (non-authoritative client metadata).
 * Decisions from this module are UI hints only. Supabase RLS and trusted
 * backend authorization must independently enforce every operation.
 */
function validatePolicy(policy) {
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    throw new TypeError("Policy must be an object.");
  }
  if (typeof policy.id !== "string" || !/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(policy.id)) {
    throw new TypeError("Policy id format is invalid.");
  }
  if (
    !Array.isArray(policy.allowedRoles) ||
    policy.allowedRoles.length === 0 ||
    policy.allowedRoles.some(role => typeof role !== "string" || !/^[a-z][a-z0-9_]*$/.test(role))
  ) {
    throw new TypeError("Policy must declare at least one valid role.");
  }
  return Object.freeze({
    id: policy.id,
    allowedRoles: Object.freeze([...new Set(policy.allowedRoles)])
  });
}

export function createPolicyCatalog(definitions = []) {
  if (!Array.isArray(definitions)) throw new TypeError("Policy definitions must be an array.");
  const policies = new Map();
  for (const definition of definitions) {
    const policy = validatePolicy(definition);
    if (policies.has(policy.id)) throw new Error("Duplicate policy id: " + policy.id);
    policies.set(policy.id, policy);
  }

  function getPolicy(policyId) {
    return policies.get(policyId) || null;
  }

  function evaluate(policyId, principal) {
    const policy = getPolicy(policyId);
    if (
      !policy ||
      !principal ||
      typeof principal !== "object" ||
      typeof principal.role !== "string" ||
      !/^[a-z][a-z0-9_]*$/.test(principal.role)
    ) {
      return false;
    }
    return policy.allowedRoles.includes(principal.role);
  }

  return Object.freeze({
    getPolicy,
    evaluate,
    list: () => Object.freeze([...policies.values()])
  });
}
