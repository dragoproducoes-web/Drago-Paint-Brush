import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutosaveRecord,ProjectStore} from '../src/storage.js';
const png=()=>new Blob(['fake png bytes'],{type:'image/png'});
test('autosave records preserve the PNG blob and validated document metadata',()=>{
  const blob=png(),record=createAutosaveRecord(blob,1400,900,1234);
  assert.equal(record.id,'autosave');assert.equal(record.blob,blob);assert.equal(record.width,1400);assert.equal(record.height,900);assert.equal(record.updatedAt,1234);
});
test('autosave rejects invalid document dimensions instead of storing a broken project',()=>{
  assert.throws(()=>createAutosaveRecord(png(),0,900,1234),RangeError);
  assert.throws(()=>createAutosaveRecord(png(),1400,Number.NaN,1234),RangeError);
});
test('local storage absence does not throw or block the drawing session',async()=>{
  const store=new ProjectStore({indexedDBApi:null});
  assert.equal(await store.save(createAutosaveRecord(png(),20,10,1234)),false);assert.equal(await store.load(),null);
});
test('IndexedDB open failures are reported as non-fatal save and restore results',async()=>{
  const failingApi={open(){throw new Error('storage disabled');}};
  const store=new ProjectStore({indexedDBApi:failingApi});
  assert.equal(await store.save(createAutosaveRecord(png(),20,10,1234)),false);assert.equal(await store.load(),null);
});
test('IndexedDB store saves and restores the last project record',async()=>{
  const records=new Map();
  const database={
    objectStoreNames:{contains:()=>true},
    transaction(){
      const transaction={error:null};
      transaction.objectStore=()=>({
        put(record){queueMicrotask(()=>{records.set(record.id,record);transaction.oncomplete?.();});},
        get(id){const request={result:null,error:null};queueMicrotask(()=>{request.result=records.get(id)||null;request.onsuccess?.();});return request;}
      });
      return transaction;
    }
  };
  const indexedDBApi={open(){const request={result:database,error:null};queueMicrotask(()=>request.onsuccess?.());return request;}};
  const store=new ProjectStore({indexedDBApi}),record=createAutosaveRecord(png(),320,200,4567);
  assert.equal(await store.save(record),true);
  const restored=await store.load();
  assert.equal(restored.id,'autosave');assert.equal(restored.width,320);assert.equal(restored.height,200);assert.equal(restored.updatedAt,4567);assert.equal(restored.blob,record.blob);
});
