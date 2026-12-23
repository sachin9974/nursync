/**
 * Invitation acceptance use case.
 */
export function createInvitationWorkflows({ repository } = {}) {
  if (!repository || typeof repository.acceptInvitation !== "function") {
    throw new TypeError("An invitation repository is required.");
  }

  async function acceptUserInvitation(token) {
    if (typeof token !== "string" || !token.trim()) {
      throw new Error("Invitation token is missing or invalid.");
    }
    const data = await repository.acceptInvitation(token.trim());
    if (!data?.success) throw new Error(data?.error || "Invitation acceptance failed.");
    return data;
  }

  return Object.freeze({ acceptUserInvitation });
}
