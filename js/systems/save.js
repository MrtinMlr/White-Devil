import { G,P } from '../core/state.js';
// localStorage: progress + settings.
export function saveProgress(){localStorage.setItem('wd-save',JSON.stringify(
 {spawn:P.spawn,mor:P.mor,souls:P.souls,choice:G.wounded?G.wounded.done:false}))}
export function hasSave(){return!!localStorage.getItem('wd-save')}

export const saveSettings=()=>localStorage.setItem('wd-set',JSON.stringify(G.S));
export const loadSave=()=>{try{return JSON.parse(localStorage.getItem('wd-save'))}catch(e){return null}};
