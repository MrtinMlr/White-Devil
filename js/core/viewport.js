import { W,H,$ } from './utils.js';
// Canvas fitting, portrait rotate prompt, fullscreen landscape.
export function fit(){const s=Math.min(innerWidth/W,innerHeight/H);
 cv.style.width=Math.floor(W*s)+'px';cv.style.height=Math.floor(H*s)+'px';
 const st=$('stage');st.style.width=cv.style.width;st.style.height=cv.style.height}
let rotateDismissed=false;
export function checkRotate(){const portrait=innerHeight>innerWidth;
 $('rotate').classList.toggle('on',portrait&&!rotateDismissed&&
  matchMedia('(pointer:coarse)').matches)}
async function goLandscape(){try{await document.documentElement.requestFullscreen({navigationUI:'hide'})}catch(e){}
 try{await screen.orientation.lock('landscape')}catch(e){}
 setTimeout(()=>{fit();checkRotate()},350)}
export function toggleFS(){if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 else document.documentElement.requestFullscreen().catch(()=>{})}

/* ---------------- i18n ---------------- */

export function initViewport(){
 addEventListener('resize',()=>{fit();checkRotate()});
 addEventListener('orientationchange',()=>setTimeout(()=>{fit();checkRotate()},120));
 if(window.visualViewport)visualViewport.addEventListener('resize',fit);
 document.addEventListener('fullscreenchange',()=>setTimeout(fit,60));
 $('rotateBtn').onclick=()=>{rotateDismissed=true;$('rotate').classList.remove('on');goLandscape()};
 $('rotateSkip').onclick=()=>{rotateDismissed=true;$('rotate').classList.remove('on');fit()};
 $('fsBtn').onclick=toggleFS;
}
