import test from "node:test";
import assert from "node:assert/strict";
import {hashPassword,verifyPassword,newSessionToken,hashToken} from "../src/security.js";
import {assertApprovedRole,requireRoles,requireHospital,APPROVED_ROLES} from "../src/authorization.js";
test("passwords use salted scrypt and verify only the matching password",async()=>{const hash=await hashPassword("correct horse battery staple");assert.notEqual(hash,"correct horse battery staple");assert.equal(await verifyPassword("correct horse battery staple",hash),true);assert.equal(await verifyPassword("wrong password",hash),false);});
test("password policy rejects weak passwords",async()=>{await assert.rejects(()=>hashPassword("short"));});
test("session tokens are random and keyed digests are not reusable across installations",()=>{const a=newSessionToken(),b=newSessionToken();assert.notEqual(a,b);assert.notEqual(hashToken(a),a);assert.equal(hashToken(a).length,64);assert.notEqual(hashToken(a,"hospital-secret-123456789012345678901234567890"),hashToken(a,"other-hospital-secret-123456789012345678901234567890"));});
test("only the eight approved roles are accepted",()=>{assert.equal(APPROVED_ROLES.length,8);for(const role of APPROVED_ROLES)assert.doesNotThrow(()=>assertApprovedRole(role));assert.throws(()=>assertApprovedRole("quality_manager"),{status:403});});
test("role and hospital boundaries deny missing or mismatched scope",()=>{assert.throws(()=>requireRoles(null,["hospital_admin"]),{status:401});assert.throws(()=>requireRoles({role:"staff_nurse"},["hospital_admin"]),{status:403});assert.throws(()=>requireHospital({hospital_id:"a"},"b"),{status:404});});
