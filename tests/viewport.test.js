import test from 'node:test';
import assert from 'node:assert/strict';
import { pointerToCanvasPoint, zoomScrollOffset, clampZoom, canvasStageSize, scrollViewportByWheel } from '../src/viewport.js';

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

test('canvas stage adds scrollable margins when scaled document exceeds the viewport',()=> {
  assert.deepEqual(canvasStageSize(1400,900,1000,700),{width:1492,height:992});
});

test('canvas stage stays viewport-sized when the scaled document fits',()=> {
  assert.deepEqual(canvasStageSize(500,400,1000,700),{width:1000,height:700});
});

test('canvas stage calculates overflow independently for each axis',()=> {
  assert.deepEqual(canvasStageSize(1400,400,1000,700),{width:1492,height:700});
});

test('vertical trackpad wheel input advances the canvas viewport when vertical content overflows', () => {
  const viewport = {scrollLeft:0,scrollTop:0,scrollWidth:1000,scrollHeight:1800,clientWidth:800,clientHeight:700};
  assert.equal(scrollViewportByWheel(viewport,0,180,0),true);
  assert.equal(viewport.scrollTop,180);
  assert.equal(viewport.scrollLeft,0);
});

test('horizontal trackpad wheel input advances the canvas viewport independently', () => {
  const viewport = {scrollLeft:0,scrollTop:40,scrollWidth:1600,scrollHeight:900,clientWidth:800,clientHeight:700};
  assert.equal(scrollViewportByWheel(viewport,120,0,0),true);
  assert.equal(viewport.scrollLeft,120);
  assert.equal(viewport.scrollTop,40);
});

test('wheel input supports line and page delta modes', () => {
  const viewport = {scrollLeft:0,scrollTop:0,scrollWidth:1200,scrollHeight:1800,clientWidth:800,clientHeight:600};
  assert.equal(scrollViewportByWheel(viewport,0,3,1),true);
  assert.equal(viewport.scrollTop,48);
  assert.equal(scrollViewportByWheel(viewport,0,1,2),true);
  assert.equal(viewport.scrollTop,648);
});

test('wheel scrolling clamps to the actual content limits and reports no movement at an edge', () => {
  const viewport = {scrollLeft:0,scrollTop:1090,scrollWidth:1000,scrollHeight:1800,clientWidth:800,clientHeight:700};
  assert.equal(scrollViewportByWheel(viewport,0,500,0),true);
  assert.equal(viewport.scrollTop,1100);
  assert.equal(scrollViewportByWheel(viewport,0,50,0),false);
  assert.equal(viewport.scrollTop,1100);
});

test('wheel scrolling ignores invalid deltas and does not invent overflow', () => {
  const viewport = {scrollLeft:0,scrollTop:0,scrollWidth:800,scrollHeight:700,clientWidth:800,clientHeight:700};
  assert.equal(scrollViewportByWheel(viewport,0,100,0),false);
  assert.equal(scrollViewportByWheel(viewport,Number.NaN,Number.POSITIVE_INFINITY,0),false);
  assert.equal(viewport.scrollTop,0);
});
