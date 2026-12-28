import test from 'node:test';
import assert from 'node:assert/strict';
import { createLayerPanel } from '../src/layer-panel.js';

class FakeRoot {
  constructor() {
    this.innerHTML='';
    this.listeners=new Map();
    this.controls=new Map([['#layer-name-input',{value:''}],['#layer-opacity',{value:'100'}]]);
  }
  addEventListener(type,callback) {
    const events=this.listeners.get(type)||[];
    events.push(callback);this.listeners.set(type,events);
  }
  querySelector(selector) { return this.controls.get(selector)||null; }
  dispatch(type,target) {
    for(const callback of this.listeners.get(type)||[]) {
      callback({target,preventDefault(){},stopPropagation(){}});
    }
  }
}
function target(action,layerId='',extra={}) {
  return {
    dataset:{layerAction:action,...(layerId?{layerId}:{}),...extra},
    closest(selector) {
      if(selector==='[data-layer-action]'&&this.dataset.layerAction)return this;
      if(selector==='[data-layer-opacity]'&&this.dataset.layerOpacity!==undefined)return this;
      return null;
    }
  };
}
function createHarness(layers,selectedLayerId) {
  const root=new FakeRoot();
  const commands=[];
  const selections=[];
  const doc={layers,selectedLayerId,activeRasterLayerId:'paint'};
  const panel=createLayerPanel({
    root,
    getDocument:()=>doc,
    selectLayer:id=>{selections.push(id);doc.selectedLayerId=id;},
    executeLayerCommand:(action,args)=>{commands.push([action,args]);}
  });
  return {root,panel,commands,selections,doc};
}

const raster=(id,name='Raster')=>({id,name,type:'raster',role:'content',visible:true,opacity:1,locked:false});
const text=(id,name='Texto')=>({id,name,type:'text',visible:true,opacity:1,locked:false});

test('renders top layer first with active selection, layer type, visibility and lock states',()=>{
  const h=createHarness([raster('paper','Papel'),raster('paint','Pintura'),text('title','Título')],'paint');
  h.panel.render();
  const html=h.root.innerHTML;
  assert.ok(html.indexOf('Título')<html.indexOf('Pintura'));
  assert.ok(html.indexOf('Pintura')<html.indexOf('Papel'));
  assert.match(html,/data-layer-type="text"/);
  assert.match(html,/data-layer-type="raster"/);
  assert.match(html,/aria-pressed="true"/);
  assert.match(html,/data-layer-action="toggle-visible"/);
  assert.match(html,/data-layer-action="toggle-lock"/);
});

test('escapes layer names before inserting them into panel markup',()=>{
  const h=createHarness([raster('paper','Papel'),text('x','<script>alert(1)</script>')],'x');
  h.panel.render();
  assert.doesNotMatch(h.root.innerHTML,/<script>/);
  assert.match(h.root.innerHTML,/&lt;script&gt;/);
});

test('selects clicked layer rows through the selection callback',()=>{
  const h=createHarness([raster('paper','Papel'),raster('paint','Pintura')],'paint');
  h.panel.render();
  h.root.dispatch('click',target('select','paper'));
  assert.deepEqual(h.selections,['paper']);
});

test('routes each visible, lock, reorder, duplicate and delete control to the command API',()=>{
  const h=createHarness([raster('paper','Papel'),raster('paint','Pintura')],'paint');
  h.panel.render();
  for(const action of ['toggle-visible','toggle-lock','move-up','move-down','duplicate','delete']) {
    h.root.dispatch('click',target(action,'paint'));
  }
  assert.deepEqual(h.commands.map(call=>call[0]),[
    'toggle-visible','toggle-lock','move-up','move-down','duplicate','delete'
  ]);
  assert.ok(h.commands.every(call=>call[1].layerId==='paint'));
});

test('exposes a functional add-raster control',()=>{
  const h=createHarness([raster('paper','Papel')],'paper');
  h.panel.render();
  h.root.dispatch('click',target('add-raster'));
  assert.deepEqual(h.commands,[['add-raster',{}]]);
});

test('renames the selected layer using the inspector text field',()=>{
  const h=createHarness([raster('paper','Papel'),text('title','Título')],'title');
  h.panel.render();
  h.root.controls.get('#layer-name-input').value='Legenda';
  h.root.dispatch('click',target('rename','title'));
  assert.deepEqual(h.commands,[['rename',{layerId:'title',name:'Legenda'}]]);
});

test('updates selected layer opacity from the range control',()=>{
  const h=createHarness([raster('paper','Papel'),raster('paint','Pintura')],'paint');
  h.panel.render();
  const input=target('', 'paint',{layerOpacity:'true'});
  input.value='35';
  h.root.dispatch('input',input);
  h.root.dispatch('change',input);
  assert.deepEqual(h.commands,[['preview-opacity',{layerId:'paint',opacity:.35}],['commit-opacity',{layerId:'paint'}]]);
});

test('disables structural controls for the required background layer',()=>{
  const h=createHarness([raster('paper','Papel')],'paper');
  h.panel.render();
  const html=h.root.innerHTML;
  assert.match(html,/data-layer-id="paper"[^>]*data-layer-role="background"/);
  assert.match(html,/data-layer-action="delete"[^>]*disabled/);
  assert.match(html,/data-layer-action="move-down"[^>]*disabled/);
  assert.match(html,/data-layer-action="toggle-lock"[^>]*disabled/);
});
