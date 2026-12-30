import { G,P } from '../core/state.js';
import { clamp } from '../core/utils.js';
// Morality axis -100 (devil) .. +100 (angel). Choices and kills move it;
// appearance (horns/halo, cloak) and the demo ending read from it.
export const MORALITY={spare:+30,killWounded:-30,killEnemy:-2};
export function shiftMorality(delta){P.mor=clamp(P.mor+delta,-100,100);return P.mor}
export function moralityForm(mor=P.mor){return mor<-25?'devil':mor>25?'angel':'human'}
export function endingKey(mor=P.mor){return mor>25?'endAngel':mor<-25?'endDevil':'endMid'}
