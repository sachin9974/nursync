import { assertRolePolicy } from "../../core/authorization.js";
import {reserveEmployeeId,listEmployeeReservations,linkReservedEmployeeId} from "../../data/employee-reservation-repository.js";
function requireHr(profile){assertRolePolicy("employee-reservations.manage",profile);}
export async function createEmployeeIdReservation({supabase,profile,payload}){requireHr(profile);return reserveEmployeeId({supabase,payload:{...payload,hospital_id:profile.hospital_id}});}
export async function getEmployeeIdReservations({supabase,profile}){requireHr(profile);return listEmployeeReservations({supabase,hospitalId:profile.hospital_id});}
export async function linkEmployeeIdReservation({supabase,profile,reservationId}){requireHr(profile);if(!reservationId)throw new Error("Reservation ID is required.");return linkReservedEmployeeId({supabase,reservationId});}
