import test from "node:test";
import assert from "node:assert/strict";
import {RubbleArchive,MAX_RUBBLE_BUCKETS,PIECES_PER_RUBBLE_BUCKET} from "./rubbleArchive";
import {slabFragmentSize} from "./fragmentProportions";
import type {DebrisDescriptor} from "./types";

const piece=(id:string,partId="wall",material:DebrisDescriptor["material"]="brick"):DebrisDescriptor=>({
  id,partId,material,shape:"chunk",position:[0,0,0],
  rotation:[0,0,0],size:[1,1,1],impulse:[0,0,0],volume:1
});

test("slab sizing preserves volume and limits thickness",()=>{
  const size=slabFragmentSize(1,.22);
  assert.ok(size[1]<=.22);
  assert.ok(Math.abs(size[0]*size[1]*size[2]-1)<1e-9);
});

test("archive emits grounded irregular angular chunk/slab clusters (never giant pyramids) and conserves volume",()=>{
  const archive=new RubbleArchive();
  for(let i=0;i<150;i++)archive.add(piece(String(i),"wall",i%2===0?"concrete":"brick"),[i*4,0,0]);
  assert.ok(archive.count<=MAX_RUBBLE_BUCKETS*PIECES_PER_RUBBLE_BUCKET);
  assert.equal(archive.volume(),150);
  const snap=archive.snapshot();
  assert.ok(Math.abs(snap.reduce((v,d)=>v+d.volume,0)-150)<1e-6);
  // Verify irregular angular shapes and bounded low-profile rubble heights.
  assert.ok(snap.every(d=>d.shape==="chunk"||d.shape==="slab"));
  assert.ok(snap.every(d=>d.size[1]<=0.46));
  assert.ok(snap.every(d=>d.position[1]>=0 && d.position[1]<0.6));
});

test("part-specific reset clears its archived contribution",()=>{
  const archive=new RubbleArchive();
  archive.add(piece("a","a"),[0,0,0]);archive.add(piece("b","b"),[0,0,0]);
  archive.clear("a");assert.equal(archive.volume("a"),0);assert.equal(archive.volume(),1);
  archive.clear();assert.equal(archive.count,0);
});
