import test from "node:test";import assert from "node:assert/strict";import {createEmployeeIdReservation,getEmployeeIdReservations,linkEmployeeIdReservation} from "../../js/application/use-cases/employee-reservation-workflows.js";
const profile=(role="hr_manager")=>({id:"u1",role,is_active:true,hospital_id:"h1"});
test("Super Admin cannot create, list or link employee reservations",async()=>{let calls=0;const supabase={functions:{invoke(){calls++;}}};await assert.rejects(createEmployeeIdReservation({supabase,profile:profile("super_admin"),payload:{}}));await assert.rejects(getEmployeeIdReservations({supabase,profile:profile("super_admin")}));await assert.rejects(linkEmployeeIdReservation({supabase,profile:profile("super_admin"),reservationId:"r1"}));assert.equal(calls,0);});
test("reservation creation binds the authenticated hospital",async()=>{let body;const supabase={functions:{async invoke(name,args){body=args.body;return {data:{success:true},error:null};}}};await createEmployeeIdReservation({supabase,profile:profile(),payload:{temp_employee_id:"TEMP-NUR-AMD-26-0001"}});assert.equal(body.hospital_id,"h1");});

test("linking an existing staff record delegates to the trusted atomic Edge Function",async()=>{
  let invocation;
  const supabase={functions:{async invoke(name,args){invocation={name,body:args.body};return {data:{success:true,temp_employee_id:"TEMP-NUR-AMD-26-0001"},error:null};}}};
  const result=await linkEmployeeIdReservation({supabase,profile:profile(),reservationId:"reservation-1"});
  assert.deepEqual(invocation,{name:"hr-link-reserved-employee-id",body:{reservation_id:"reservation-1"}});
  assert.equal(result.temp_employee_id,"TEMP-NUR-AMD-26-0001");
});
