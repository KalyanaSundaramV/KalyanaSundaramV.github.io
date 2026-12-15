import test from "node:test";
import assert from "node:assert/strict";
import {sweepCamera} from "./cameraClearance";

test("sweep stops before a solid wall even when destination is clear",()=>{
  const result={x:0,y:0,z:0};
  const reached=sweepCamera({x:-1,y:0,z:0},{x:1,y:0,z:0},result,p=>Math.abs(p.x)<.25);
  assert.equal(reached,false);
  assert.ok(result.x<=-.25);
});

test("clear doorway permits camera travel",()=>{
  const result={x:0,y:0,z:0};
  assert.equal(sweepCamera({x:-1,y:2,z:0},{x:1,y:2,z:0},result,p=>Math.abs(p.x)<.25&&p.y<1),true);
  assert.equal(result.x,1);
});

test("large moves use bounded samples; no teleport",()=>{
  const result={x:0,y:0,z:0};let checks=0;
  assert.equal(sweepCamera({x:0,y:0,z:0},{x:40,y:0,z:0},result,()=>{checks++;return false;}),false);
  assert.ok(checks<=20);
  assert.ok(result.x<3);
});
