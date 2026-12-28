import test from 'node:test';
import assert from 'node:assert/strict';
import { pointerToCanvasPoint, zoomScrollOffset, clampZoom } from '../src/viewport.js';

test('pointer coordinates map CSS pixels to native canvas pixels at any display scale',()=>{
  const rect={left:50,top:25,width:200,height:100};
  assert.deepEqual(pointerToCanvasPoint(150,75,rect,2000,1000),{x:1000,y:500});
});
test('pointer coordinates clamp safely when pointer capture moves outside the canvas',()=>{
  const rect={left:10,top:20,width:100,height:50};
  assert.deepEqual(pointerToCanvasPoint(-50,200,rect,400,200),{x:0,y:200});
  assert.equal(pointerToCanvasPoint(10,20,{...rect,width:0},400,200),null);
});
test('zoom scroll offset keeps the point under the cursor stationary',()=>{
  assert.equal(zoomScrollOffset(120,200,1,1.5),280);
  assert.equal(zoomScrollOffset(120,200,1,1),120);
});
test('zoom is constrained to a usable range',()=>{
  assert.equal(clampZoom(.01),.15);
  assert.equal(clampZoom(10),4);
  assert.equal(clampZoom(Number.NaN),1);
});
