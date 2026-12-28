import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createTextLayer, createRasterLayer } from '../src/document.js';
import { createDocumentRasterSurfaces } from '../src/raster.js';
import {
  ProjectRestoreError,
  serializeProject,
  migrateLegacyAutosave,
  hydrateProject
} from '../src/project-io.js';

function contextRecorder() {
  return {
    operations:[],
    fillStyle:'',
    fillRect(...args){this.operations.push(['fillRect',this.fillStyle,...args]);},
    drawImage(...args){this.operations.push(['drawImage',...args]);}
  };
}
function canvasFactory() {
  const context=contextRecorder();
  return {width:0,height:0,context,getContext(type){return type==='2d'?context:null;}};
}
function idFactory() {
  let next=0;
  return ()=>'doc-layer-'+(++next);
}
function encodeCanvas(canvas) {
  return new Blob([JSON.stringify({
    width:canvas.width,height:canvas.height,operations:canvas.context.operations
  })],{type:'image/png'});
}
function makeDocument() {
  const document=createDocument({width:120,height:90,name:'Estudo',idFactory:idFactory()});
  const paint=document.layers[1];
  paint.name='Tinta';
  paint.opacity=.75;
  paint.visible=true;
  const extra=createRasterLayer({id:'raster-extra',name:'Textura',opacity:.42,visible:false,locked:true});
  document.layers.push(extra);
  const text=createTextLayer({
    id:'caption',name:'Legenda',text:'Ãção 😀\nSegunda linha',
    x:9,y:11,width:88,height:42,rotation:.2,fontFamily:'Georgia',
    fontSize:34,fontWeight:700,italic:true,color:'#ab12ef',align:'center',
    lineHeight:1.4,letterSpacing:1.5,opacity:.63
  });
  document.layers.push(text);
  document.selectedLayerId=text.id;
  return document;
}

test('serializes every raster layer separately and preserves editable text and layer metadata',async()=>{
  const document=makeDocument();
  const surfaces=createDocumentRasterSurfaces(document,canvasFactory);
  surfaces.get(document.layers[1].id).context.operations.push(['paint','red']);
  surfaces.get('raster-extra').context.operations.push(['paint','texture']);
  const compositeOnly=canvasFactory();compositeOnly.width=120;compositeOnly.height=90;
  compositeOnly.context.operations.push(['flattened','must-not-be-used']);
  const record=await serializeProject(document,surfaces,encodeCanvas,123456);

  assert.equal(record.id,'autosave');
  assert.equal(record.schemaVersion,2);
  assert.equal(record.updatedAt,123456);
  assert.equal(record.document.name,'Estudo');
  assert.equal(record.document.width,120);
  assert.equal(record.document.height,90);
  assert.deepEqual(record.document.layers.map(layer=>layer.id),document.layers.map(layer=>layer.id));
  assert.deepEqual(Object.keys(record.rasterBlobs).sort(),['doc-layer-1','doc-layer-2','raster-extra'].sort());
  assert.equal(record.rasterBlobs[document.layers[1].id].type,'image/png');
  const restoredText=record.document.layers.find(layer=>layer.id==='caption');
  assert.equal(restoredText.type,'text');
  assert.equal(restoredText.text,'Ãção 😀\nSegunda linha');
  assert.equal(restoredText.fontFamily,'Georgia');
  assert.equal(restoredText.fontSize,34);
  assert.equal(restoredText.fontWeight,700);
  assert.equal(restoredText.italic,true);
  assert.equal(restoredText.color,'#ab12ef');
  assert.equal(restoredText.align,'center');
  assert.equal(restoredText.lineHeight,1.4);
  assert.equal(restoredText.letterSpacing,1.5);
  assert.equal(record.document.layers[1].opacity,.75);
  assert.equal(record.document.layers[2].visible,false);
  assert.equal(record.document.layers[2].locked,true);
  assert.equal('blob' in record,false);
  assert.doesNotMatch(await record.rasterBlobs[document.layers[1].id].text(),/flattened/);
});

test('serialization refuses missing raster surfaces rather than saving an incomplete document',async()=>{
  const document=makeDocument();
  const surfaces=createDocumentRasterSurfaces(document,canvasFactory);
  surfaces.delete('raster-extra');
  await assert.rejects(
    serializeProject(document,surfaces,encodeCanvas),
    error=>error instanceof ProjectRestoreError && /superfície raster/i.test(error.message)
  );
});

test('serialization rejects invalid canvas encoders and non-PNG output',async()=>{
  const document=makeDocument();
  const surfaces=createDocumentRasterSurfaces(document,canvasFactory);
  await assert.rejects(serializeProject(document,surfaces,null),TypeError);
  await assert.rejects(
    serializeProject(document,surfaces,async()=>new Blob(['jpeg'],{type:'image/jpeg'})),
    ProjectRestoreError
  );
});

test('hydration recreates independent canvases and restores each raster layer plus structured text',async()=>{
  const document=makeDocument();
  const surfaces=createDocumentRasterSurfaces(document,canvasFactory);
  surfaces.get(document.layers[1].id).context.operations.push(['paint','brush']);
  surfaces.get('raster-extra').context.operations.push(['paint','grain']);
  const record=await serializeProject(document,surfaces,encodeCanvas,456);
  const decoded=[];
  const restored=await hydrateProject(record,{
    canvasFactory,
    decodeBlob:async blob=>{
      decoded.push(blob);
      return {width:120,height:90,blob,decoded:true};
    }
  });
  assert.equal(restored.document.schemaVersion,2);
  assert.deepEqual(restored.document.layers.map(layer=>layer.id),document.layers.map(layer=>layer.id));
  assert.equal(restored.document.selectedLayerId,'caption');
  assert.equal(restored.document.layers.find(layer=>layer.id==='caption').text,'Ãção 😀\nSegunda linha');
  assert.equal(restored.rasterSurfaces.size,3);
  assert.equal(decoded.length,3);
  assert.ok(restored.rasterSurfaces.get(document.layers[1].id).context.operations.some(op=>op[0]==='drawImage'));
  assert.ok(restored.rasterSurfaces.get('raster-extra').context.operations.some(op=>op[0]==='drawImage'));
  assert.notEqual(restored.rasterSurfaces.get(document.layers[1].id).canvas,surfaces.get(document.layers[1].id).canvas);
});

test('migrates a flattened legacy PNG into a locked image base plus transparent active paint layer',async()=>{
  const legacyBlob=new Blob(['old flattened art'],{type:'image/png'});
  const drawn=[];
  const migrated=await migrateLegacyAutosave({
    id:'autosave',blob:legacyBlob,width:120,height:90,updatedAt:789
  },{
    decodeBlob:async blob=>({width:120,height:90,legacyBlob:blob}),
    canvasFactory,
    idFactory:idFactory(),
    canvasToBlob:async canvas=>{
      drawn.push(canvas.context.operations);
      return encodeCanvas(canvas);
    }
  });

  assert.equal(migrated.schemaVersion,2);
  assert.equal(migrated.updatedAt,789);
  assert.equal(migrated.document.layers.length,2);
  const base=migrated.document.layers[0];
  const paint=migrated.document.layers[1];
  assert.equal(base.role,'image');
  assert.equal(base.name,'Imagem recuperada');
  assert.equal(base.locked,true);
  assert.equal('backgroundColor' in base,false);
  assert.equal(paint.role,'content');
  assert.equal(paint.locked,false);
  assert.equal(migrated.document.selectedLayerId,paint.id);
  assert.equal(migrated.document.activeRasterLayerId,paint.id);
  assert.deepEqual(Object.keys(migrated.rasterBlobs).sort(),[base.id,paint.id].sort());
  assert.ok(drawn.some(operations=>operations.some(operation=>operation[0]==='drawImage')));
});

test('migrates legacy JPEG/WebP content without depending on the source MIME type',async()=>{
  const legacyBlob=new Blob(['old lossy image'],{type:'image/webp'});
  const migrated=await migrateLegacyAutosave({
    blob:legacyBlob,width:32,height:24,updatedAt:456
  },{
    decodeBlob:async()=>({width:32,height:24}),
    canvasFactory,
    idFactory:idFactory(),
    canvasToBlob:encodeCanvas
  });
  assert.equal(migrated.document.width,32);
  assert.equal(migrated.rasterBlobs[migrated.document.layers[0].id].type,'image/png');
});

test('unknown schema versions and malformed documents fail closed',async()=>{
  await assert.rejects(
    hydrateProject({id:'autosave',schemaVersion:99}),
    ProjectRestoreError
  );
  await assert.rejects(
    hydrateProject({id:'autosave',schemaVersion:2,document:{schemaVersion:2,width:0,height:90,layers:[]},rasterBlobs:{}}),
    ProjectRestoreError
  );
});

test('missing layer blobs and duplicate layer IDs are rejected before hydration',async()=>{
  const document=makeDocument();
  const surfaces=createDocumentRasterSurfaces(document,canvasFactory);
  const record=await serializeProject(document,surfaces,encodeCanvas);
  const missing={...record,rasterBlobs:{...record.rasterBlobs}};
  delete missing.rasterBlobs[document.layers[1].id];
  await assert.rejects(hydrateProject(missing,{canvasFactory,decodeBlob:async()=>({width:120,height:90})}),ProjectRestoreError);
  const duplicate={...record,document:{...record.document,layers:[...record.document.layers,{...record.document.layers[1]}]}};
  await assert.rejects(hydrateProject(duplicate,{canvasFactory,decodeBlob:async()=>({width:120,height:90})}),ProjectRestoreError);
});

test('decode failures do not mutate the supplied project record',async()=>{
  const document=makeDocument();
  const surfaces=createDocumentRasterSurfaces(document,canvasFactory);
  const record=await serializeProject(document,surfaces,encodeCanvas,987);
  const originalJSON=JSON.stringify({ ...record, rasterBlobs:Object.keys(record.rasterBlobs) });
  await assert.rejects(
    hydrateProject(record,{canvasFactory,decodeBlob:async()=>{throw new Error('bad image');}}),
    ProjectRestoreError
  );
  assert.equal(JSON.stringify({ ...record, rasterBlobs:Object.keys(record.rasterBlobs) }),originalJSON);
});
