// Mobile-only decorative divider placement. Never move the header contents.
(() => {
 const media=matchMedia('(max-width:47.999rem)'),header=document.querySelector('.header-inner');
 if(!header)return;
 const logo=header.querySelector('.header-logo'),wordmark=header.querySelector('.wordmark'),name=header.querySelector('.desktop-brand-name'),menu=header.querySelector('.mobile-menu summary');
 if(!logo||!wordmark||!name||!menu)return;
 const inkCache=new WeakMap();let pending=false;
 const logoRight=()=>{
  const rect=logo.getBoundingClientRect();let fraction=inkCache.get(logo);
  if(fraction==null){
   const canvas=document.createElement('canvas');canvas.width=logo.naturalWidth;canvas.height=logo.naturalHeight;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(logo,0,0);
   const {data}=ctx.getImageData(0,0,canvas.width,canvas.height),clip=getComputedStyle(logo).clipPath.match(/ellipse\(([\d.]+)% ([\d.]+)% at ([\d.]+)% ([\d.]+)%\)/);
   let right=-1;
   for(let y=0;y<canvas.height;y++)for(let x=canvas.width-1;x>right;x--){
    if(clip&&((x/canvas.width-Number(clip[3])/100)/(Number(clip[1])/100))**2+((y/canvas.height-Number(clip[4])/100)/(Number(clip[2])/100))**2>1)continue;
    const i=(y*canvas.width+x)*4;if(data[i+3]>32&&Math.min(data[i],data[i+1],data[i+2])<244){right=x;break;}
   }
   fraction=right>=0?(right+1)/canvas.width:1;inkCache.set(logo,fraction);
  }
  return rect.left+rect.width*fraction;
 };
 const align=()=>{
  pending=false;
  if(!media.matches||(!document.body.classList.contains('mobile-home-page')&&!header.classList.contains('has-centered-mobile-brand'))){header.classList.remove('has-balanced-mobile-dividers');return;}
  if(!logo.complete||!logo.naturalWidth||!name.getClientRects().length)return;
  const border=getComputedStyle(wordmark);if(parseFloat(border.borderLeftWidth)===0||parseFloat(border.borderRightWidth)===0)return;
  const range=document.createRange();range.selectNodeContents(name);const textRect=range.getBoundingClientRect(),style=getComputedStyle(name),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  ctx.font=`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const text=style.textTransform==='uppercase'?name.textContent.toLocaleUpperCase(document.documentElement.lang||undefined):name.textContent,ink=ctx.measureText(text),factor=ink.width?textRect.width/ink.width:1;
  const left=textRect.left-ink.actualBoundingBoxLeft*factor,right=textRect.left+ink.actualBoundingBoxRight*factor;
  const menuRect=menu.getBoundingClientRect(),menuStyle=getComputedStyle(menu),bars=getComputedStyle(menu,'::after'),barsWidth=parseFloat(bars.width);
  if(!Number.isFinite(barsWidth))return;
  const contentLeft=menuRect.left+parseFloat(menuStyle.borderLeftWidth)+parseFloat(menuStyle.paddingLeft),contentWidth=menuRect.width-parseFloat(menuStyle.borderLeftWidth)-parseFloat(menuStyle.borderRightWidth)-parseFloat(menuStyle.paddingLeft)-parseFloat(menuStyle.paddingRight);
  const menuLeft=contentLeft+(contentWidth-barsWidth)/2,headRect=header.getBoundingClientRect(),wordRect=wordmark.getBoundingClientRect();
  let visibleLogoRight;try{visibleLogoRight=logoRight();}catch{return;}
  if(left<=visibleLogoRight||menuLeft<=right)return;
  header.style.setProperty('--mobile-divider-left',`${(visibleLogoRight+left)/2-headRect.left}px`);
  header.style.setProperty('--mobile-divider-right',`${(right+menuLeft)/2-headRect.left}px`);
  header.style.setProperty('--mobile-divider-top',`${wordRect.top-headRect.top}px`);
  header.style.setProperty('--mobile-divider-height',`${wordRect.height}px`);
  header.classList.add('has-balanced-mobile-dividers');
 };
 const schedule=()=>{if(!pending){pending=true;requestAnimationFrame(align);}};
 document.fonts.ready.then(schedule);document.fonts.addEventListener?.('loadingdone',schedule);logo.addEventListener('load',()=>{inkCache.delete(logo);schedule();});window.addEventListener('resize',schedule);
 if(media.addEventListener)media.addEventListener('change',schedule);else media.addListener(schedule);
 const observer=new ResizeObserver(schedule);[header,logo,name,menu].forEach(e=>observer.observe(e));
 new MutationObserver(schedule).observe(name,{subtree:true,childList:true,characterData:true});
 new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
 schedule();
})();
