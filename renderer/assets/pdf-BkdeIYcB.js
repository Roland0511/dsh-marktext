const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./jspdf.es.min-C3wCFXoH.js","./index-ebxM-Uti.js","./index-tVUMdylN.css","./pdf-text-B6Srp0ON.js"])))=>i.map(i=>d[i]);
import{_}from"./index-ebxM-Uti.js";const C=595.28,M=841.89,p=36,g=794,D=2,N=(C-p*2)/g,k=`
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff !important;
    color: #111111;
    display: block !important;
    overflow: visible !important;
    height: auto !important;
    width: ${g}px;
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
`;function H(o){const e=document.createElement("iframe");e.setAttribute("aria-hidden","true"),e.style.cssText=["position: fixed","left: -20000px","top: 0",`width: ${g}px`,"height: 1200px","border: 0","opacity: 0","pointer-events: none"].join(";"),document.body.appendChild(e);const t=e.contentDocument;t.open(),t.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'),t.close(),t.documentElement.style.colorScheme="light";for(const r of document.querySelectorAll('link[rel="stylesheet"]')){if(!r.href)continue;const a=t.createElement("link");a.rel="stylesheet",a.href=r.href,t.head.appendChild(a)}for(const r of document.querySelectorAll("style"))t.head.appendChild(t.importNode(r,!0));const n=t.createElement("style");n.textContent=k,t.head.appendChild(n);const i=t.createElement("div");i.innerHTML=o;for(const r of i.querySelectorAll(".mu-active"))r.classList.remove("mu-active");return t.body.appendChild(i),{frame:e,doc:t,root:i.firstElementChild||i}}async function L(o){try{await o.fonts?.ready}catch{}const e=Array.from(o.images||[]);await Promise.all(e.map(t=>typeof t.decode=="function"?t.decode().catch(()=>{}):new Promise(n=>{t.complete?n():(t.addEventListener("load",n,{once:!0}),t.addEventListener("error",n,{once:!0}))})))}function W(o){return new Promise(e=>{const t=o.defaultView;t&&typeof t.requestAnimationFrame=="function"?t.requestAnimationFrame(()=>e()):setTimeout(e,50)})}function R(o){if(!o)return 0;const e=typeof o.textContent=="string"?o.textContent.length:0,t=typeof o.querySelectorAll=="function"?o.querySelectorAll("*").length:0;return e*1e3+t}const I=o=>new Promise(e=>setTimeout(e,o));async function q(o,e={}){const t=e.expectedChars??0,n=t>400?t*.2:0,i=e.quietMs??160,r=e.timeoutMs??3e3,a=e.intervalMs??80,l=Date.now();let s=-1,d=Date.now(),c=0,m=0;for(;Date.now()-l<r;){const u=R(o);if(m=typeof o?.textContent=="string"?o.textContent.length:0,c+=1,u!==s)s=u,d=Date.now();else if(Date.now()-d>=i&&m>=n)return{stable:!0,waitedMs:Date.now()-l,samples:c,textLength:m};await I(a)}return{stable:!1,waitedMs:Date.now()-l,samples:c,textLength:m}}function F(o,e,t=220){const n=Math.max(0,Math.floor(e-t)),i=Math.floor(e)-n;if(i<=0)return e;let r;try{r=o.getContext("2d").getImageData(0,n,o.width,i).data}catch{return e}for(let a=i-1;a>=0;a-=1){let l=!0;for(let s=0;s<o.width;s+=1){const d=(a*o.width+s)*4;if(r[d+3]!==0&&(r[d]<250||r[d+1]<250||r[d+2]<250)){l=!1;break}}if(l)return n+a}return e}function O(o,e,t,n){n.width=o.width,n.height=t;const i=n.getContext("2d");i.fillStyle="#ffffff",i.fillRect(0,0,n.width,n.height),i.drawImage(o,0,e,o.width,t,0,0,o.width,t);const r=n.toDataURL("image/png"),a=n.toDataURL("image/jpeg",.92);return a.length<r.length*.8?{format:"JPEG",data:a}:{format:"PNG",data:r}}async function P(o={}){const e=o.element||document.getElementById("editor");if(!e)throw new Error("no document element to export");const t=`${o.name||"document"}.pdf`,[{default:n},{jsPDF:i}]=await Promise.all([_(()=>import("./html2canvas-pro.esm-DK5AoSyl.js"),[],import.meta.url),_(()=>import("./jspdf.es.min-C3wCFXoH.js").then(l=>l.j),__vite__mapDeps([0,1,2]),import.meta.url)]);await q(e);const{frame:r,doc:a}=H(e.outerHTML);try{await L(a);const l=a.body.firstElementChild||a.body,s=Math.max(1,Math.ceil(l.getBoundingClientRect().height)+8);r.style.height=`${s}px`;const d=await n(a.body,{backgroundColor:"#ffffff",scale:D,useCORS:!0,logging:!1,windowWidth:g,windowHeight:s,width:g,height:s}),c=C-p*2,m=M-p*2,u=c/d.width,y=Math.max(1,Math.floor(m/u)),b=new i({unit:"pt",format:"a4",compress:!0}),S=document.createElement("canvas");let w=0,f=0;for(;f<d.height;){const E=d.height-f,x=Math.min(y,E);let h=x;if(x<E){const A=F(d,f+x)-f;A>y*.6&&(h=A)}if(w>0&&h<12)break;const T=O(d,f,h,S),v=h*u;w>0&&b.addPage("a4","portrait"),b.addImage(T.data,T.format,p,p,c,v,void 0,"FAST"),w+=1,f+=h}return{blob:b.output("blob"),pages:w,filename:t,metrics:{canvasWidth:d.width,canvasHeight:d.height,sliceHeight:y}}}finally{r.remove()}}async function j(o={}){try{if(globalThis.__dshmktForceRasterPdf===!0)return{...await P(o),engine:"raster"};const{exportTextPdf:e}=await _(async()=>{const{exportTextPdf:t}=await import("./pdf-text-B6Srp0ON.js");return{exportTextPdf:t}},__vite__mapDeps([3,1,2]),import.meta.url);return await e(o)}catch(e){if(e?.code==="PDF_SNAPSHOT_INCOMPLETE")throw e;return console.warn("[dsh-marktext] text PDF failed, falling back to raster:",e),{...await P(o),engine:"raster"}}}const z=Object.freeze(Object.defineProperty({__proto__:null,exportPdf:j,exportRasterPdf:P},Symbol.toStringTag,{value:"Module"}));export{p as M,N as P,g as S,L as a,H as c,W as n,z as p,q as w};
