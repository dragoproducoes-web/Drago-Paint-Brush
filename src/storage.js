export function createAutosaveRecord(blob,width,height,updatedAt=Date.now()) {
  if(!blob||typeof blob.size!=='number'||typeof blob.type!=='string')throw new TypeError('Autosave requires a Blob.');
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new RangeError('Autosave dimensions must be positive finite numbers.');
  return {id:'autosave',blob,width:Math.round(width),height:Math.round(height),updatedAt:Number.isFinite(updatedAt)?updatedAt:Date.now()};
}
export class ProjectStore {
  constructor({indexedDBApi=globalThis.indexedDB,dbName='drago-paint-studio'}={}) {
    this.indexedDBApi=indexedDBApi;this.dbName=dbName;this.databasePromise=null;
  }
  open() {
    if(!this.indexedDBApi)return Promise.reject(new Error('IndexedDB is unavailable.'));
    if(this.databasePromise)return this.databasePromise;
    this.databasePromise=new Promise((resolve,reject)=>{
      let request;
      try{request=this.indexedDBApi.open(this.dbName,1);}catch(error){reject(error);return;}
      request.onupgradeneeded=()=>{
        const database=request.result;
        if(!database.objectStoreNames.contains('projects'))database.createObjectStore('projects',{keyPath:'id'});
      };
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error||new Error('Could not open local project storage.'));
      request.onblocked=()=>reject(new Error('Local project storage is blocked by another tab.'));
    });
    return this.databasePromise;
  }
  async save(record) {
    try{
      if(!record||record.id!=='autosave'||!record.blob)throw new TypeError('Invalid autosave record.');
      const database=await this.open();
      return await new Promise((resolve,reject)=>{
        let transaction;
        try{transaction=database.transaction('projects','readwrite');transaction.objectStore('projects').put(record);}
        catch(error){reject(error);return;}
        transaction.oncomplete=()=>resolve(true);
        transaction.onerror=()=>reject(transaction.error||new Error('Autosave failed.'));
        transaction.onabort=()=>reject(transaction.error||new Error('Autosave was aborted.'));
      });
    }catch{return false;}
  }
  async load() {
    try{
      const database=await this.open();
      return await new Promise((resolve,reject)=>{
        let transaction,request;
        try{transaction=database.transaction('projects','readonly');request=transaction.objectStore('projects').get('autosave');}
        catch(error){reject(error);return;}
        request.onsuccess=()=>resolve(request.result||null);
        request.onerror=()=>reject(request.error||new Error('Could not load the local project.'));
        transaction.onabort=()=>reject(transaction.error||new Error('Project read was aborted.'));
      });
    }catch{return null;}
  }
}
