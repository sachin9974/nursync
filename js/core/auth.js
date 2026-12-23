// Stable core authentication facade; orchestration and persistence stay layered.
import * as authRepository from "../data/auth-repository.js";
import { createAuthWorkflows } from "../application/use-cases/auth-workflows.js";

const auth = createAuthWorkflows({ repository: authRepository });

export const signUp = auth.signUp;
export const login = auth.login;
export const logout = auth.logout;
export const getSession = auth.getSession;
export const getProfile = auth.getProfile;
