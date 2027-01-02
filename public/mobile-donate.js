(() => {
 const media=matchMedia('(max-width:47.999rem)'),template=document.querySelector('#mobile-donate-content');
 if(!template)return;
 const onChange=()=>location.reload();if(media.addEventListener)media.addEventListener('change',onChange);else media.addListener(onChange);
 if(!media.matches){
  // A phone-only project must never silently become a different desktop gift.
  const params=new URLSearchParams(location.search),requested=params.get('project')||params.get('designation')||params.get('designationId');
  const causes=JSON.parse(template.content.querySelector('#md-project-data')?.textContent||'[]');
  if(causes.some(cause=>cause.projects.some(project=>project.rootProjectId&&project.id===requested)))location.replace(new URL('projects.html#projects-animal-welfare',location.href).href);
  return;
 }
 document.body.classList.add('mobile-home-page','mobile-donate-page');
 const purposeArtwork=new Map([...document.querySelector('#donate-desktop-content').content.querySelectorAll('.give-cause')].map(el=>[el.querySelector('input').value,el.querySelector('svg').cloneNode(true)]));
 document.querySelector('#main').replaceChildren(template.content.cloneNode(true));
 const root=document.querySelector('.mobile-donate'),purpose=root.querySelector('#md-purpose'),project=root.querySelector('#md-project'),custom=root.querySelector('#giving-custom'),data=JSON.parse(root.querySelector('#md-project-data').textContent);
 // These two approved dialogs were previously initialized only on desktop.
 for(const [index,selector] of [[2,'.donate-inkind-dialog'],[3,'.donate-corporate-dialog']]){
  const dialog=root.parentElement.querySelector(selector),trigger=root.querySelectorAll('.give-other-action')[index];
  if(!dialog||!trigger)continue;
  document.body.append(dialog);dialog.id=index===2?'mobile-donate-resources':'mobile-donate-partnerships';if(index===3){const intro=dialog.querySelector('.corporate-mobile-content>p');intro.id='corporate-mobile-intro';dialog.setAttribute('aria-describedby',intro.id);}
  if(index===2){dialog.querySelector('.inkind-modal-x').setAttribute('aria-label','Close In-Kind Contributions');const divider=dialog.querySelector('.bank-modal-request + .bank-modal-divider');if(divider)dialog.querySelector('.bank-modal-email').before(divider);}
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',dialog.id);
  let opener;trigger.addEventListener('click',event=>{event.preventDefault();opener=document.activeElement;dialog.showModal();dialog.scrollTop=0;});
  dialog.querySelector('.bank-modal-x').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>opener?.focus({preventScroll:true}));
 }
 // Keep the established selects as the checkout's canonical values; only their mobile UI changes.
 const generalNames={'human-rights-dignity':'Human Rights & Dignity – General Support','humanitarian-assistance':'Humanitarian Assistance – General Support','animal-welfare':'Animal Welfare – General Support','environmental-conservation':'Environmental Protection – General Support'};
 const colors={'general-support':['#102b49','#fffdf8'],'support-operations':['#102b49','#fffdf8'],'human-rights-dignity':['#7834a6','#f3edf8'],'humanitarian-assistance':['#b91c2c','#fff0ef'],'animal-welfare':['#935321','#f8f1e7'],'environmental-conservation':['#238044','#eef6ec']};
 const oldPurpose=purpose.closest('.md-select');oldPurpose.hidden=true;root.querySelector('.md-project-group').hidden=true;
 purposeArtwork.set('general-support',oldPurpose.querySelector('svg').cloneNode(true));
 const operationsIcon=oldPurpose.querySelector('svg').cloneNode(true);operationsIcon.replaceChildren();
 for(const d of ['M4 22V4h16v18M2 22h20M9 22v-5h6v5','M8 8h1m6 0h1M8 12h1m6 0h1']){const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);operationsIcon.append(path);}
 purposeArtwork.set('support-operations',operationsIcon);
 const menu=document.createElement('div');menu.className='md-purpose-menu';
 const trigger=document.createElement('button');trigger.type='button';trigger.id='md-purpose-trigger';trigger.className='md-select md-purpose md-purpose-trigger';trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','md-purpose-options');
 const triggerIcon=document.createElement('span');triggerIcon.className='md-purpose-icon';const triggerText=document.createElement('span');triggerText.className='md-purpose-text';trigger.append(triggerIcon,triggerText);
 const options=document.createElement('div');options.id='md-purpose-options';options.className='md-purpose-options';options.setAttribute('role','radiogroup');options.setAttribute('aria-label','Donation Purpose');options.hidden=true;
 menu.append(trigger,options);oldPurpose.after(menu);root.querySelector('label[for="md-purpose"]').htmlFor=trigger.id;
 const finalButtons=[];const causeGroups=[];const projectNavigation=new Map([...root.querySelector('#md-project-navigation').content.querySelectorAll('[data-project-id]')].map(link=>[link.dataset.projectId,link]));
 function projectLink(parent,id){const source=projectNavigation.get(id);if(!source)return false;const button=document.createElement('button');button.type='button';button.className=source.className+' md-project-link';button.dataset.projectId=id;button.append(...[...source.childNodes].map(node=>node.cloneNode(true)));button.querySelector('.mp-chevron')?.remove();button.setAttribute('role','radio');const check=document.createElement('span');check.className='md-purpose-check';check.textContent='';check.setAttribute('aria-hidden','true');button.append(check);const causeId=data.find(cause=>cause.projects.some(item=>item.id===id)).id;button.addEventListener('click',()=>choose(causeId,id));parent.append(button);finalButtons.push({button,check,causeId,projectId:id});return true;}
 function projectSelection(id=project.value){
  const cause=data.find(c=>c.projects.some(p=>p.id===id)),selection=cause?.projects.find(p=>p.id===id);
  if(!selection?.rootProjectId)return null;
  const registeredProject=cause.projects.find(p=>p.id===selection.rootProjectId);
  return registeredProject?{cause,selection,project:registeredProject}:null;
 }
 function showProjectLines(container,details){
  let name=container.querySelector('.md-purpose-project-name'),support=container.querySelector('.md-purpose-support-name');
  if(!name||!support){name=document.createElement('span');name.className='md-purpose-project-name';support=document.createElement('span');support.className='md-purpose-support-name';container.replaceChildren(name,support);}
  if(name.textContent!==details.project.name)name.textContent=details.project.name;
  if(support.textContent!==details.selection.supportPurpose)support.textContent=details.selection.supportPurpose;
  container.style.setProperty('--purpose-color',colors[details.cause.id][0]);
 }
 const supportAreas=JSON.parse(root.querySelector('#md-animal-support-data').textContent),requestedSupportArea=supportAreas.find(area=>area.id===new URLSearchParams(location.search).get('supportArea'));
 function selectedSupportArea(){return purpose.value==='animal-welfare'&&project.value===purpose.value?requestedSupportArea:null;}
 const summary=root.querySelector('.md-summary'),purposeRow=root.querySelector('#md-summary-purpose').closest('.md-summary-row');
 function projectSummaryRow(label,id){const row=document.createElement('div'),term=document.createElement('dt'),value=document.createElement('dd');row.className='md-summary-row';row.hidden=true;term.textContent=label;value.id=id;row.append(term,value);purposeRow.before(row);return row;}
 const projectCauseRow=projectSummaryRow('Cause','md-summary-project-cause'),projectNameRow=projectSummaryRow('Project','md-summary-project-name');


 function decorate(button,id){const color=colors[id];button.style.setProperty('--purpose-color',color[0]);button.style.setProperty('--purpose-background',color[1]);const art=purposeArtwork.get(id)?.cloneNode(true)||oldPurpose.querySelector('svg').cloneNode(true);button.append(art);}
 function closeMenu(focus=false){options.hidden=true;trigger.setAttribute('aria-expanded','false');syncPurposeMenu();if(focus)trigger.focus();}
 function choose(causeId,projectId){purpose.value=causeId;selectPurpose(projectId);purpose.dispatchEvent(new Event('change',{bubbles:true}));if(projectId){project.value=projectId;project.dispatchEvent(new Event('change',{bubbles:true}));}closeMenu(true);}
 function finalOption(parent,label,causeId,projectId,withIcon=false){const button=document.createElement('button');button.type='button';button.className='md-purpose-option';button.setAttribute('role','radio');if(withIcon)decorate(button,causeId);const text=document.createElement('span');text.textContent=label;const check=document.createElement('span');check.className='md-purpose-check';check.textContent='';check.setAttribute('aria-hidden','true');button.append(text,check);button.addEventListener('click',()=>choose(causeId,projectId));parent.append(button);finalButtons.push({button,check,causeId,projectId});}
 finalOption(options,'Our Overall Mission','general-support',undefined,true);
 finalOption(options,'Support Our Operations','support-operations',undefined,true);
 for(const cause of data){const group=document.createElement('div');group.className='md-purpose-cause';group.style.setProperty('--purpose-color',colors[cause.id][0]);group.style.setProperty('--purpose-background',cause.id==='animal-welfare'?'#f3e7d9':colors[cause.id][1]);const button=document.createElement('button');button.type='button';button.className='md-purpose-cause-toggle';decorate(button,cause.id);const label=document.createElement('span');label.textContent=cause.name;button.append(label);button.setAttribute('aria-expanded','false');const children=document.createElement('div');children.id='md-options-'+cause.id;children.className='md-purpose-children';children.hidden=true;button.setAttribute('aria-controls',children.id);button.addEventListener('click',()=>{const open=children.hidden;for(const item of causeGroups){item.children.hidden=true;item.button.setAttribute('aria-expanded','false');}children.hidden=!open;button.setAttribute('aria-expanded',String(open));});group.append(button,children);options.append(group);causeGroups.push({id:cause.id,button,children});finalOption(children,generalNames[cause.id],cause.id,cause.id);const renderedProjects=new Set();
  for(const item of cause.projects){
   if(!item.rootProjectId){if(!projectLink(children,item.id))finalOption(children,item.name,cause.id,item.id);continue;}
   if(renderedProjects.has(item.rootProjectId))continue;renderedProjects.add(item.rootProjectId);
   const registered=cause.projects.find(p=>p.id===item.rootProjectId);if(!registered)continue;
   projectLink(children,registered.id);
  }}
 function syncPurposeMenu(){
  const expanded=!options.hidden,area=selectedSupportArea(),details=projectSelection()||(area?{cause:{id:purpose.value},project:{name:generalNames[purpose.value]},selection:{supportPurpose:area.name}}:null);
  triggerText.classList.toggle('md-project-purpose',!!details&&!expanded);
  if(details&&!expanded)showProjectLines(triggerText,details);
  else{const name=expanded?'Choose a Purpose':project.value?project.selectedOptions[0]?.textContent:purpose.selectedOptions[0].textContent;if(triggerText.textContent!==name)triggerText.textContent=name;}
  const iconId=expanded?'general-support':purpose.value,art=purposeArtwork.get(iconId)||oldPurpose.querySelector('svg');
  if(triggerIcon.dataset.purpose!==iconId){triggerIcon.replaceChildren(art.cloneNode(true));triggerIcon.dataset.purpose=iconId;}
  triggerIcon.style.color=colors[iconId][0];
  for(const item of finalButtons){const registered=projectSelection(item.projectId),selected=item.causeId===purpose.value&&(!item.projectId||item.projectId===project.value||registered?.project.id===details?.project.id&&!!details);item.check.hidden=false;item.button.setAttribute('aria-checked',String(selected));}
 }
 trigger.addEventListener('click',()=>{const open=options.hidden;options.hidden=!open;trigger.setAttribute('aria-expanded',String(open));syncPurposeMenu();if(open){for(const item of causeGroups){const selected=item.id===purpose.value;item.children.hidden=!selected;item.button.setAttribute('aria-expanded',String(selected));}}});
 document.addEventListener('click',e=>{if(!e.composedPath().includes(menu))closeMenu();});
 menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeMenu(true);return;}if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();if(options.hidden){options.hidden=false;trigger.setAttribute('aria-expanded','true');syncPurposeMenu();}const buttons=[...options.querySelectorAll('button,a[href]')].filter(b=>b.getClientRects().length);let i=buttons.indexOf(document.activeElement);i=e.key==='Home'?0:e.key==='End'?buttons.length-1:e.key==='ArrowDown'?(i+1)%buttons.length:(i-1+buttons.length)%buttons.length;buttons[i]?.focus();});
 const methodNames={card:'Credit / Debit Card',paypal:'PayPal',ach:'Bank Account (ACH)'};
 function update(){
  const selected=root.querySelector('[name=giving-amount]:checked').value,frequency=root.querySelector('[name=giving-frequency]:checked').value,method=root.querySelector('[name=md-method]:checked').value;
  root.querySelector('.md-custom').hidden=selected!=='custom';custom.disabled=selected!=='custom';
  const amount=Number(selected==='custom'?custom.value:selected),valid=selected!=='custom'||(custom.value&&custom.checkValidity());
  syncPurposeMenu();
  const details=projectSelection(),summaryProject=root.querySelector('#md-summary-project'),generalCause=!details&&project.value===purpose.value?data.find(cause=>cause.id===purpose.value):null;
  const supportArea=selectedSupportArea();
  summary.classList.toggle('md-area-summary',!!supportArea);
  summary.classList.toggle('md-project-summary',!!(details||supportArea));projectCauseRow.hidden=!(details||generalCause);projectNameRow.hidden=!(details||supportArea);
  if(details){
   projectCauseRow.querySelector('dd').textContent=details.cause.name;
   projectNameRow.querySelector('dd').textContent=details.project.name;
   root.querySelector('#md-summary-purpose').textContent=details.selection.supportPurpose;
   summaryProject.hidden=true;summaryProject.textContent='';
  }else if(generalCause){
   projectCauseRow.querySelector('dd').textContent=generalCause.name;
   projectNameRow.querySelector('dd').textContent=supportArea?'General Support':'';
   root.querySelector('#md-summary-purpose').textContent=supportArea?supportArea.name:'General Support';
   summaryProject.hidden=true;summaryProject.textContent='';
  }else{
   root.querySelector('#md-summary-purpose').textContent=project.value===purpose.value?project.selectedOptions[0].textContent:purpose.selectedOptions[0].textContent;
   summaryProject.hidden=!project.value||project.value===purpose.value;summaryProject.textContent=summaryProject.hidden?'':project.selectedOptions[0].textContent;
  }
  root.querySelector('#md-summary-amount').textContent=valid?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(amount):'Enter a valid amount';
  root.querySelector('#md-summary-total').textContent=root.querySelector('#md-summary-amount').textContent;
  root.querySelector('#md-summary-frequency').textContent=frequency==='monthly'?'Monthly':'One-Time';root.querySelector('#md-summary-method').textContent=methodNames[method];
  root.querySelectorAll('.md-choice,.md-method').forEach(el=>el.classList.toggle('is-selected',el.querySelector('input').checked));
 }
 function selectPurpose(projectId){
  project.replaceChildren();
  const cause=data.find(c=>c.id===purpose.value);
  root.querySelector('.md-project-group').hidden=true;project.disabled=!cause;
  if(cause){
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
  // Restore the approved smaller lettering and fit the full selected title on
  // one line, accounting for the gold divider, icon and reserved arrow space.
  triggerText.style.removeProperty('font-size');
  const purposeTextStyle=getComputedStyle(triggerText),purposeAvailable=triggerText.clientWidth-parseFloat(purposeTextStyle.paddingLeft)-parseFloat(purposeTextStyle.paddingRight)-2;
  const purposeLabels=project.value===purpose.value&&generalNames[purpose.value]?Object.values(generalNames):[triggerText.textContent];
  const purposeMeasured=Math.max(...purposeLabels.map(label=>widthOf(label,triggerText)),1);
  triggerText.style.fontSize=parseFloat(purposeTextStyle.fontSize)*(triggerText.classList.contains('md-project-purpose')?.94:Math.min(.94,purposeAvailable/purposeMeasured))+'px';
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
