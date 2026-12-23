// Модуль index.js — операции раздела src.
export {
  createAuthApi,
  AuthError,
  ProfileAccessError,
  isProfile,
  isSession,
} from './api.js';
export { canAccess, roleNames, availableRoles } from './permissions.js';
/** @typedef {import('./api.js').Session} Session */
/** @typedef {import('./api.js').UserProfile} UserProfile */
/** @typedef {import('./api.js').Proof} Proof */
/** @typedef {ReturnType<typeof import('./api.js').createAuthApi>} AuthApi */
/** @typedef {{startLogin:(username:string)=>void,logout:()=>void,choices:()=>{id:string,label:string}[],factorHint:string,notice:string}} MockAuth */
