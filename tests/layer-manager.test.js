import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createTextLayer } from '../src/document.js';
import { DocumentHistory } from '../src/history.js';
import { LayerManager } from '../src/layer-manager.js';

function makeContext() {
  return {
    operations:[],
    fillStyle:'',
    globalAlpha:1,
    clearRect(...args){this.operations.push(['clearRect',...args]);},
    fillRect(...args){this.operations.push(['fillRect',this.fillStyle,...args]);},
    drawImage(...args){this.operations.push(['drawImage',...args]);}
  };
}
function canvasFactory() {
  const context=makeContext();
  return {width:0,height:0,context,getContext(type){return type==='2d'?context:null;}};
}
function harness() {
  const doc=createDocument({width:100,height:80,idFactory:(()=>{let n=0;return()=>'base-'+(++n);})()});
  const contexts=new Map();
  const surfaces=new Map();
  for(const layer of doc.layers){
    const canvas=canvasFactory();canvas.width=doc.width;canvas.height=doc.height;
    surfaces.set(layer.id,{canvas,context:canvas.context});
    contexts.set(layer.id,canvas.context);
  }
  const history=new DocumentHistory({maxBytes:128*1024*1024});
  let changes=0;
  const manager=new LayerManager({
    getDocument:()=>doc,
    getRasterSurfaces:()=>surfaces,
    history,
    canvasFactory,
    idFactory:(()=>{let n=0;return()=>'new-'+(++n);})(),
    onChange:()=>{changes++;},
  });
  return {doc,surfaces,contexts,history,manager,changes:()=>changes};
}

test('adds a transparent raster layer above the selected layer and makes it active',()=>{
  const {doc,surfaces,history,manager}=harness();
  const created=manager.addRaster();
  assert.equal(created.type,'raster');
  assert.equal(doc.layers.at(-1).id,created.id);
  assert.equal(doc.selectedLayerId,created.id);
  assert.equal(doc.activeRasterLayerId,created.id);
  assert.equal(surfaces.has(created.id),true);
  assert.deepEqual(surfaces.get(created.id).context.operations,[]);
  assert.equal(history.canUndo,true);
  history.undo();
  assert.equal(doc.layers.some(layer=>layer.id===created.id),false);
  assert.equal(surfaces.has(created.id),false);
  history.redo();
  assert.equal(doc.layers.at(-1).id,created.id);
  assert.equal(surfaces.has(created.id),true);
});

test('duplicates raster metadata and pixels into an independent surface',()=>{
  const {doc,surfaces,history,manager}=harness();
  const source=doc.layers[1];
  source.name='Tinta';
  source.opacity=.65;
  source.visible=false;
  const sourceSurface=surfaces.get(source.id);
  sourceSurface.context.operations.push(['pixels','existing-art']);
  const clone=manager.duplicate(source.id);
  assert.equal(clone.name,'Tinta cópia');
  assert.equal(clone.opacity,.65);
  assert.equal(clone.visible,false);
  assert.notEqual(clone.id,source.id);
  assert.notEqual(surfaces.get(clone.id).canvas,sourceSurface.canvas);
  assert.deepEqual(surfaces.get(clone.id).context.operations[0],['drawImage',sourceSurface.canvas,0,0]);
  assert.equal(doc.layers.indexOf(clone),doc.layers.indexOf(source)+1);
  history.undo();
  assert.equal(surfaces.has(clone.id),false);
  history.redo();
  assert.equal(surfaces.has(clone.id),true);
});

test('duplicates text as a new editable object preserving its typographic properties',()=>{
  const {doc,history,manager}=harness();
  const text=createTextLayer({id:'caption',text:'Ãção 😀',fontFamily:'Georgia',fontSize:72,italic:true,color:'#ab12ef'});
  doc.layers.push(text);
  doc.selectedLayerId=text.id;
  const duplicate=manager.duplicate(text.id);
  assert.equal(duplicate.type,'text');
  assert.equal(duplicate.text,text.text);
  assert.equal(duplicate.fontFamily,'Georgia');
  assert.equal(duplicate.fontSize,72);
  assert.equal(duplicate.italic,true);
  assert.equal(duplicate.color,'#ab12ef');
  assert.notEqual(duplicate.id,text.id);
  assert.equal(history.undo(),true);
  assert.equal(doc.layers.some(layer=>layer.id===duplicate.id),false);
  assert.equal(history.redo(),true);
});

test('renames layers after trimming whitespace and supports undo/redo',()=>{
  const {doc,history,manager}=harness();
  const id=doc.layers[1].id;
  assert.equal(manager.rename(id,'  Fundo de tinta  '),true);
  assert.equal(doc.layers[1].name,'Fundo de tinta');
  assert.equal(manager.rename(id,'   '),false);
  history.undo();
  assert.equal(doc.layers[1].name,'Camada 1');
  history.redo();
  assert.equal(doc.layers[1].name,'Fundo de tinta');
});

test('reorders layers without moving the required paper below the bottom',()=>{
  const {doc,history,manager}=harness();
  const first=doc.layers[1];
  const second=manager.addRaster();
  assert.equal(manager.move(first.id,'up'),true);
  assert.deepEqual(doc.layers.map(layer=>layer.id),['base-1',second.id,first.id]);
  history.undo();
  assert.deepEqual(doc.layers.map(layer=>layer.id),['base-1',first.id,second.id]);
  history.redo();
  assert.deepEqual(doc.layers.map(layer=>layer.id),['base-1',second.id,first.id]);
  assert.equal(manager.move('base-1','up'),false);
});

test('visibility and opacity are independently undoable layer attributes',()=>{
  const {doc,history,manager}=harness();
  const id=doc.layers[1].id;
  assert.equal(manager.setVisible(id,false),true);
  assert.equal(doc.layers[1].visible,false);
  assert.equal(manager.setOpacity(id,.35),true);
  assert.equal(doc.layers[1].opacity,.35);
  history.undo();
  assert.equal(doc.layers[1].opacity,1);
  history.undo();
  assert.equal(doc.layers[1].visible,true);
  history.redo();
  history.redo();
  assert.equal(doc.layers[1].visible,false);
  assert.equal(doc.layers[1].opacity,.35);
});

test('selecting text does not replace the active raster paint layer',()=>{
  const {doc,manager}=harness();
  const active=doc.activeRasterLayerId;
  const text=createTextLayer({id:'note',text:'Texto'});
  doc.layers.push(text);
  assert.equal(manager.selectLayer(text.id),true);
  assert.equal(doc.selectedLayerId,'note');
  assert.equal(doc.activeRasterLayerId,active);
});

test('locking the active paint layer selects another eligible surface or creates one',()=>{
  const {doc,surfaces,history,manager}=harness();
  const active=doc.activeRasterLayerId;
  assert.equal(manager.setLocked(active,true),true);
  assert.equal(doc.layers.find(layer=>layer.id===active).locked,true);
  assert.notEqual(doc.activeRasterLayerId,active);
  const next=doc.layers.find(layer=>layer.id===doc.activeRasterLayerId);
  assert.equal(next.type,'raster');
  assert.equal(next.locked,false);
  assert.equal(surfaces.has(next.id),true);
  history.undo();
  assert.equal(doc.activeRasterLayerId,active);
  assert.equal(doc.layers.find(layer=>layer.id===active).locked,false);
});

test('deleting an active raster removes it from the document but preserves pixels for undo',()=>{
  const {doc,surfaces,history,manager}=harness();
  const spare=manager.addRaster();
  const pixels=surfaces.get(spare.id).context;
  pixels.operations.push(['pixels','keep-me']);
  assert.equal(manager.delete(spare.id),true);
  assert.equal(doc.layers.some(layer=>layer.id===spare.id),false);
  assert.equal(surfaces.has(spare.id),false);
  assert.notEqual(doc.activeRasterLayerId,spare.id);
  history.undo();
  assert.equal(surfaces.has(spare.id),true);
  assert.deepEqual(surfaces.get(spare.id).context.operations,[['pixels','keep-me']]);
  history.redo();
  assert.equal(surfaces.has(spare.id),false);
});

test('required paper cannot be renamed, locked differently, moved below, or deleted',()=>{
  const {doc,manager}=harness();
  const paper=doc.layers[0];
  assert.equal(manager.delete(paper.id),false);
  assert.equal(manager.move(paper.id,'up'),false);
  assert.equal(manager.rename(paper.id,'Outra'),false);
  assert.equal(manager.setLocked(paper.id,false),false);
  assert.equal(doc.layers[0].role,'background');
  assert.equal(doc.layers[0].locked,true);
});

test('layer mutations emit a change event to refresh the visible compositor and panel',()=>{
  const {manager,changes}=harness();
  manager.addRaster();
  manager.rename('new-1','Linha');
  assert.equal(changes(),2);
});


test('opacity slider previews continuously but creates one shared history entry on commit',()=>{
  const {doc,history,manager}=harness();
  const id=doc.layers[1].id;
  assert.equal(manager.beginOpacityEdit(id),true);
  assert.equal(manager.previewOpacity(id,.7),true);
  assert.equal(manager.previewOpacity(id,.35),true);
  assert.equal(doc.layers[1].opacity,.35);
  assert.equal(history.canUndo,false);
  assert.equal(manager.commitOpacityEdit(id),true);
  assert.equal(history.canUndo,true);
  history.undo();
  assert.equal(doc.layers[1].opacity,1);
  history.redo();
  assert.equal(doc.layers[1].opacity,.35);
});

test('switching layers commits the pending opacity drag before selecting',()=>{
  const {doc,history,manager}=harness();
  const id=doc.layers[1].id;
  manager.beginOpacityEdit(id);
  manager.previewOpacity(id,.5);
  assert.equal(manager.selectLayer(doc.layers[0].id),true);
  assert.equal(history.canUndo,true);
  history.undo();
  assert.equal(doc.layers[1].opacity,1);
});

test('cancel opacity drag restores the original value without history',()=>{
  const {doc,history,manager}=harness();
  const id=doc.layers[1].id;
  manager.beginOpacityEdit(id);
  manager.previewOpacity(id,.2);
  assert.equal(manager.cancelOpacityEdit(),true);
  assert.equal(doc.layers[1].opacity,1);
  assert.equal(history.canUndo,false);
});
