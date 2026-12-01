const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./jspdf.es.min-Dtdmf7_T.js","./index-_izko2VY.js","./index-CRlwGs6Q.css","./pdf-text-DCYh6bc2.js"])))=>i.map(i=>d[i]);
import{_ as b}from"./index-_izko2VY.js";const v=595.28,C=841.89,f=36,u=794,M=2,O=(v-f*2)/u,R=`
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff !important;
    color: #111111;
    display: block !important;
    overflow: visible !important;
    height: auto !important;
    width: ${u}px;
  }
  #editor, .mu-editor {
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    flex: none !important;
  }
  .mu-container {
    max-width: none !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  .mu-editor * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  /* 导出纸张上不要出现编辑器交互控件 */
  #editor .mu-code-copy,
  #editor .mu-language-input,
  #editor .mu-front-button-wrapper,
  #editor .mu-float-wrapper,
  #editor .mu-table-bar-tools,
  #editor .mu-table-drag-container,
  #editor .mu-image-toolbar,
  #editor .mu-format-picker,
  #editor .mu-image-selector,
  #editor .mu-front-menu,
  #editor .mu-quick-insert,
  #editor .mu-preview-tools,
  #editor .mu-table-column-tools {
    display: none !important;
  }
  /* 离屏舞台里 muya 的表格边框依赖主题变量，兜底成明确颜色 */
  .mu-editor table {
    border-collapse: collapse !important;
    width: 100% !important;
  }
  .mu-editor table th,
  .mu-editor table td {
    border: 1px solid #d6d9e0 !important;
    padding: 6px 10px !important;
    text-align: left;
  }
  .mu-editor table th {
    background: #f6f7f9 !important;
    font-weight: 600;
  }
  .mu-thematic-break {
    position: relative;
  }
`;function H(o){const e=document.createElement("iframe");e.setAttribute("aria-hidden","true"),e.style.cssText=["position: fixed","left: -20000px","top: 0",`width: ${u}px`,"height: 1200px","border: 0","opacity: 0","pointer-events: none"].join(";"),document.body.appendChild(e);const t=e.contentDocument;t.open(),t.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'),t.close(),t.documentElement.style.colorScheme="light";for(const r of document.querySelectorAll('link[rel="stylesheet"]')){if(!r.href)continue;const a=t.createElement("link");a.rel="stylesheet",a.href=r.href,t.head.appendChild(a)}for(const r of document.querySelectorAll("style"))t.head.appendChild(t.importNode(r,!0));const n=t.createElement("style");n.textContent=R,t.head.appendChild(n);const i=t.createElement("div");i.innerHTML=o;for(const r of i.querySelectorAll(".mu-active"))r.classList.remove("mu-active");return t.body.appendChild(i),{frame:e,doc:t,root:i.firstElementChild||i}}async function D(o){try{await o.fonts?.ready}catch{}const e=Array.from(o.images||[]);await Promise.all(e.map(t=>typeof t.decode=="function"?t.decode().catch(()=>{}):new Promise(n=>{t.complete?n():(t.addEventListener("load",n,{once:!0}),t.addEventListener("error",n,{once:!0}))})))}function q(o){return new Promise(e=>{const t=o.defaultView;t&&typeof t.requestAnimationFrame=="function"?t.requestAnimationFrame(()=>e()):setTimeout(e,50)})}function I(o,e,t=220){const n=Math.max(0,Math.floor(e-t)),i=Math.floor(e)-n;if(i<=0)return e;let r;try{r=o.getContext("2d").getImageData(0,n,o.width,i).data}catch{return e}for(let a=i-1;a>=0;a-=1){let c=!0;for(let l=0;l<o.width;l+=1){const d=(a*o.width+l)*4;if(r[d+3]!==0&&(r[d]<250||r[d+1]<250||r[d+2]<250)){c=!1;break}}if(c)return n+a}return e}function L(o,e,t,n){n.width=o.width,n.height=t;const i=n.getContext("2d");i.fillStyle="#ffffff",i.fillRect(0,0,n.width,n.height),i.drawImage(o,0,e,o.width,t,0,0,o.width,t);const r=n.toDataURL("image/png"),a=n.toDataURL("image/jpeg",.92);return a.length<r.length*.8?{format:"JPEG",data:a}:{format:"PNG",data:r}}async function y(o={}){const e=o.element||document.getElementById("editor");if(!e)throw new Error("no document element to export");const t=`${o.name||"document"}.pdf`,[{default:n},{jsPDF:i}]=await Promise.all([b(()=>import("./html2canvas-pro.esm-DK5AoSyl.js"),[],import.meta.url),b(()=>import("./jspdf.es.min-Dtdmf7_T.js").then(c=>c.j),__vite__mapDeps([0,1,2]),import.meta.url)]),{frame:r,doc:a}=H(e.outerHTML);try{await D(a);const c=a.body.firstElementChild||a.body,l=Math.max(1,Math.ceil(c.getBoundingClientRect().height)+8);r.style.height=`${l}px`;const d=await n(a.body,{backgroundColor:"#ffffff",scale:M,useCORS:!0,logging:!1,windowWidth:u,windowHeight:l,width:u,height:l}),x=v-f*2,A=C-f*2,_=x/d.width,p=Math.max(1,Math.floor(A/_)),g=new i({unit:"pt",format:"a4",compress:!0}),k=document.createElement("canvas");let h=0,m=0;for(;m<d.height;){const P=d.height-m,w=Math.min(p,P);let s=w;if(w<P){const T=I(d,m+w)-m;T>p*.6&&(s=T)}if(h>0&&s<12)break;const E=L(d,m,s,k),S=s*_;h>0&&g.addPage("a4","portrait"),g.addImage(E.data,E.format,f,f,x,S,void 0,"FAST"),h+=1,m+=s}return{blob:g.output("blob"),pages:h,filename:t,metrics:{canvasWidth:d.width,canvasHeight:d.height,sliceHeight:p}}}finally{r.remove()}}async function j(o={}){try{if(globalThis.__dshmktForceRasterPdf===!0)return{...await y(o),engine:"raster"};const{exportTextPdf:e}=await b(async()=>{const{exportTextPdf:t}=await import("./pdf-text-DCYh6bc2.js");return{exportTextPdf:t}},__vite__mapDeps([3,1,2]),import.meta.url);return await e(o)}catch(e){return console.warn("[dsh-marktext] text PDF failed, falling back to raster:",e),{...await y(o),engine:"raster"}}}const G=Object.freeze(Object.defineProperty({__proto__:null,exportPdf:j,exportRasterPdf:y},Symbol.toStringTag,{value:"Module"}));export{f as M,O as P,u as S,H as c,q as n,G as p,D as w};
