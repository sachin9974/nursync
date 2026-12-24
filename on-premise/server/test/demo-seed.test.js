import test from "node:test";
import assert from "node:assert/strict";
import {seedDemo} from "../src/demo-seed.js";

test("synthetic demo seed requires explicit opt-in",async()=>{
 await assert.rejects(()=>seedDemo({}, {enabled:false}),/Demo seed is disabled/);
});

test("synthetic demo seed refuses to touch a non-empty hospital database",async()=>{
 const pool={async query(){return {rows:[{hospitals:1,users:12}]};}};
 await assert.rejects(()=>seedDemo(pool,{enabled:true}),/fresh empty database/);
});
