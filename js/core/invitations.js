// Stable invitation workflow composition boundary.
import * as invitationRepository from "../data/invitation-repository.js";
import { createInvitationWorkflows } from "../application/use-cases/invitation-workflows.js";

const invitations = createInvitationWorkflows({ repository: invitationRepository });
export const acceptUserInvitation = invitations.acceptUserInvitation;
