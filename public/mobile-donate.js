(() => {
 const media=matchMedia('(max-width:47.999rem)'),template=document.querySelector('#mobile-donate-content');
 if(!template)return;
 const onChange=()=>location.reload();if(media.addEventListener)media.addEventListener('change',onChange);else media.addListener(onChange);
 if(!media.matches)return;
 document.body.classList.add('mobile-home-page','mobile-donate-page');
 document.querySelector('#main').replaceChildren(template.content.cloneNode(true));
 const root=document.querySelector('.mobile-donate'),purpose=root.querySelector('#md-purpose'),project=root.querySelector('#md-project'),custom=root.querySelector('#giving-custom'),data=JSON.parse(root.querySelector('#md-project-data').textContent);
 // These two approved dialogs were previously initialized only on desktop.
 for(const [index,selector] of [[2,'.donate-inkind-dialog'],[3,'.donate-corporate-dialog']]){
  const dialog=root.parentElement.querySelector(selector),trigger=root.querySelectorAll('.give-other-action')[index];
  if(!dialog||!trigger)continue;
  document.body.append(dialog);dialog.id=index===2?'mobile-donate-resources':'mobile-donate-partnerships';
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',dialog.id);
  let opener;trigger.addEventListener('click',event=>{event.preventDefault();opener=document.activeElement;dialog.showModal();dialog.scrollTop=0;});
  dialog.querySelector('.bank-modal-x').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>opener?.focus({preventScroll:true}));
 }
 const methodNames={card:'Credit / Debit Card',paypal:'PayPal',ach:'Bank Account (ACH)'};
 function update(){
  const selected=root.querySelector('[name=giving-amount]:checked').value,frequency=root.querySelector('[name=giving-frequency]:checked').value,method=root.querySelector('[name=md-method]:checked').value;
  root.querySelector('.md-custom').hidden=selected!=='custom';custom.disabled=selected!=='custom';
  const amount=Number(selected==='custom'?custom.value:selected),valid=selected!=='custom'||(custom.value&&custom.checkValidity());
  root.querySelector('#md-summary-purpose').textContent=purpose.selectedOptions[0].textContent;
  const summaryProject=root.querySelector('#md-summary-project');summaryProject.hidden=!project.value||project.value===purpose.value;summaryProject.textContent=summaryProject.hidden?'':project.selectedOptions[0].textContent;
  root.querySelector('#md-summary-amount').textContent=valid?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(amount):'Enter a valid amount';
  root.querySelector('#md-summary-total').textContent=root.querySelector('#md-summary-amount').textContent;
  root.querySelector('#md-summary-frequency').textContent=frequency==='monthly'?'Monthly':'One-Time';root.querySelector('#md-summary-method').textContent=methodNames[method];
  root.querySelectorAll('.md-choice,.md-method').forEach(el=>el.classList.toggle('is-selected',el.querySelector('input').checked));
 }
 function selectPurpose(projectId){
  project.replaceChildren();
  const cause=data.find(c=>c.id===purpose.value);
  root.querySelector('.md-project-group').hidden=!cause;project.disabled=!cause;
  if(cause){
   const generalNames={'human-rights-dignity':'General Human Rights & Dignity Support','humanitarian-assistance':'General Humanitarian Assistance Support','animal-welfare':'General Animal Welfare Support','environmental-conservation':'General Environmental Protection Support'};
   project.add(new Option(generalNames[cause.id],cause.id));
   cause.projects.forEach(p=>project.add(new Option(p.name,p.id)));
   if([...project.options].some(o=>o.value===projectId))project.value=projectId;
  }
  update();
 }
 purpose.addEventListener('change',()=>selectPurpose());root.addEventListener('change',update);custom.addEventListener('input',update);
 const params=new URLSearchParams(location.search),requested=params.get('project')||params.get('designation')||params.get('designationId'),cause=data.find(c=>c.id===params.get('cause')||c.id===requested||c.projects.some(p=>p.id===requested));if(cause)purpose.value=cause.id;selectPurpose(requested);
 // Online checkout is intentionally unavailable until provider integration is verified.
 root.querySelector('.md-donate').disabled=true;
 root.querySelector('#payment-status a').addEventListener('click',event=>{event.preventDefault();const offline=root.querySelector('.md-other');offline.open=true;offline.scrollIntoView({behavior:'smooth',block:'start'});});
 // Measure actual glyph widths, preserving natural word wrapping for longer content.
 let scheduled=false;
 const fit=()=>{
  scheduled=false;
  // Keep the approved payment-row height while changing only its lettering.
  const row=root.querySelector('.md-methods'),sizing=document.createElement('div');sizing.className='mobile-donate';sizing.setAttribute('aria-hidden','true');
  Object.assign(sizing.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',width:row.getBoundingClientRect().width+'px'});
  const referenceRow=row.cloneNode(true);referenceRow.style.removeProperty('height');
  referenceRow.querySelectorAll('input').forEach(input=>{input.removeAttribute('name');input.tabIndex=-1;});
  referenceRow.querySelectorAll('.md-method>span').forEach(span=>{span.style.removeProperty('font-size');span.style.removeProperty('line-height');span.style.fontWeight='700';});
  sizing.append(referenceRow);document.body.append(sizing);row.style.height=referenceRow.getBoundingClientRect().height+'px';sizing.remove();
  const probe=document.createElement('span');probe.className='md-text-measure';probe.setAttribute('aria-hidden','true');probe.setAttribute('translate','no');
  Object.assign(probe.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',whiteSpace:'pre',width:'max-content',maxWidth:'none',padding:'0',margin:'0',border:'0'});document.body.append(probe);
  const widthOf=(text,node)=>{const c=getComputedStyle(node);probe.style.font=c.font;probe.style.letterSpacing=c.letterSpacing;probe.textContent=text;return probe.getBoundingClientRect().width;};
  // Small proportional reductions retain the approved base fonts; measured fit
  // can reduce further for narrower widths or longer translated words.
  const groups=[['.md-method>span','lines',.94],['.donation-amounts .md-choice>span','lines',.94],['.md-summary dd','words',.94],['.md-heading,.md-box legend:not(.md-sr),.md-summary h2,.md-other>summary>span','words',.94],['.md-frequency label>span','lines',1]];
  for(const [selector,mode,cap] of groups){
   const nodes=[...root.querySelectorAll(selector)].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().width>0);nodes.forEach(n=>{n.style.removeProperty('font-size');n.style.removeProperty('line-height');});let ratio=cap;
   const sizes=nodes.map(n=>parseFloat(getComputedStyle(n).fontSize));
   const heights=nodes.map(n=>getComputedStyle(n).lineHeight);
   for(const node of nodes){
    const copy=node.cloneNode(true);copy.querySelectorAll('small').forEach(n=>n.remove());
    let text='';const walk=n=>{for(const c of n.childNodes){if(c.nodeType===3)text+=c.textContent;else if(c.nodeName==='BR')text+='\n';else walk(c);}};walk(copy);
    let available=node.getBoundingClientRect().width;
    if(node.matches('.donation-amounts .md-choice>span'))available=node.parentElement.clientWidth;
    if(node.matches('.md-frequency label>span')){const label=node.parentElement,cs=getComputedStyle(label);available=label.clientWidth-label.querySelector('input').getBoundingClientRect().width-parseFloat(cs.columnGap);}
    const pieces=mode==='words'?text.trim().split(/\s+/):text.split('\n');
    for(const piece of pieces){const measured=widthOf(piece.trim(),node);if(measured>0)ratio=Math.min(ratio,Math.max(0,available-1)/measured);}
   }
   if(ratio<1)nodes.forEach((n,i)=>{n.style.fontSize=sizes[i]*ratio+'px';n.style.lineHeight=heights[i];});
  }
  for(const select of root.querySelectorAll('.md-select select')){if(!select.getClientRects().length)continue;select.style.removeProperty('font-size');const cs=getComputedStyle(select),available=select.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),width=widthOf(select.selectedOptions[0]?.textContent||'',select),scale=Math.min(.94,available/Math.max(1,width));select.style.fontSize=parseFloat(cs.fontSize)*scale+'px';}
  const text=root.querySelector('.md-donate>span'),button=text.parentElement,heart=button.querySelector('svg');
  text.style.removeProperty('font-size');heart.style.removeProperty('width');heart.style.removeProperty('height');button.style.removeProperty('height');
  const buttonHeight=button.getBoundingClientRect().height,heartWidth=heart.getBoundingClientRect().width,heartHeight=heart.getBoundingClientRect().height;
  const cs=getComputedStyle(button),available=button.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)-parseFloat(cs.columnGap),measured=widthOf(text.textContent,text),buttonScale=Math.min(.94,available/Math.max(1,measured+heartWidth));
  text.style.fontSize=parseFloat(getComputedStyle(text).fontSize)*buttonScale+'px';heart.style.width=heartWidth*buttonScale+'px';heart.style.height=heartHeight*buttonScale+'px';button.style.height=buttonHeight+'px';
  // Fit the two approved tax-statement lines together using actual loaded glyphs.
  const tax=root.querySelector('.md-tax');tax.style.removeProperty('--md-tax-scale');
  const taxStyle=getComputedStyle(tax),availableTax=tax.clientWidth-parseFloat(taxStyle.paddingLeft)-parseFloat(taxStyle.paddingRight)-1;
  let taxScale=1;
  for(const line of tax.querySelectorAll('.md-tax-line')){const measured=widthOf(line.textContent,tax);if(measured>0)taxScale=Math.min(taxScale,availableTax/measured);}
  tax.style.setProperty('--md-tax-scale',String(Math.max(0,Math.min(1,taxScale))));
  probe.remove();
 };
 const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(fit);}};
 document.fonts.ready.then(schedule);document.fonts.addEventListener?.('loadingdone',schedule);window.addEventListener('resize',schedule);root.addEventListener('change',schedule);
 new MutationObserver(schedule).observe(root,{subtree:true,childList:true,characterData:true});
 new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
