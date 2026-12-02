import type {Category,Preferences} from './engine.js';
import {defaultPrefs} from './engine.js';import {seedCategories} from './data.js';
export type State={categories:Category[];prefs:Preferences;events:{date:string;message:string}[]};
export const initialState=():State=>({categories:structuredClone(seedCategories),prefs:{...defaultPrefs},events:[]});
function db():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open('needwise-v01',1);req.onupgradeneeded=()=>req.result.createObjectStore('state');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
export async function load():Promise<State>{const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('state','readonly');const req=tx.objectStore('state').get('household');req.onsuccess=()=>resolve(req.result??initialState());req.onerror=()=>reject(req.error);tx.oncomplete=()=>d.close();});}
export async function save(s:State):Promise<void>{const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction('state','readwrite');tx.objectStore('state').put(s,'household');tx.oncomplete=()=>{d.close();resolve()};tx.onerror=()=>{d.close();reject(tx.error)};tx.onabort=()=>{d.close();reject(tx.error)};});}
