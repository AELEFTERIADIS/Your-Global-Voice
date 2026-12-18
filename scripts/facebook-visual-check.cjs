const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url='https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/';
const files=['index','about','mission','purposes','causes','projects','get-involved','donate','contact','human-rights','humanitarian','animal-welfare','environmental-protection','andreas-elefteriadis','maximos-weimar','robert-shillenn','coming-soon'];
const viewports=[{width:1440,height:900},{width:1024,height:768},{width:390,height:844},{width:360,height:800}];
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox']});
  let clicks=0,comparisons=0;const failures=[];
  try {
    for(const viewport of viewports){
      const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:viewport.width<500,hasTouch:viewport.width<500});
      await context.route('**/*',route=>{
        if(route.request().url().startsWith('http://127.0.0.1:')) return route.continue();
        if(route.request().url()===url) return route.fulfill({status:200,contentType:'text/html',body:'<title>Verified destination (local navigation test)</title>'});
        return route.abort();
      });
      const before=await context.newPage(), after=await context.newPage();
      for(const file of files){
        const tag=viewport.width+'px '+file;
        try{
          await Promise.all([before.goto('http://127.0.0.1:8766/'+file+'.html'),after.goto('http://127.0.0.1:8765/'+file+'.html')]);
          await Promise.all([before.evaluate(()=>document.fonts.ready.then(()=>true)),after.evaluate(()=>document.fonts.ready.then(()=>true))]);
          const oldIcons=before.locator('[role="img"][aria-label^="Facebook"]');
          const newIcons=after.locator('a[aria-label^="Facebook"]');
          assert.equal(await newIcons.count(),await oldIcons.count(),tag+' icon count');
          for(let i=0;i<await newIcons.count();i++){
            const old=oldIcons.nth(i),link=newIcons.nth(i);
            assert.equal(await link.getAttribute('href'),url);assert.equal(await link.getAttribute('target'),'_blank');
            const visible=await old.isVisible();assert.equal(await link.isVisible(),visible,tag+' visibility');
            if(!visible)continue;
            // Compare the original and updated vector art, group dimensions and spacing, and actual rasterized icon.
            const geometry=async item=>item.evaluate(el=>{
              const group=el.closest('.desktop-home-social-icons,.mobile-home-socials'),g=group.getBoundingClientRect();
              const rect=e=>{const r=e.getBoundingClientRect();return [r.x-g.x,r.y-g.y,r.width,r.height].map(v=>Math.round(v*100)/100)};
              return {group:[g.width,g.height],items:Array.from(group.children,e=>({box:rect(e),art:rect(e.querySelector('svg')),background:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color})),art:el.querySelector('svg').outerHTML};
            });
            const [g1,g2]=await Promise.all([geometry(old),geometry(link)]);
            assert.deepEqual(g2,g1,tag+' icon geometry, adjacent spacing and art');
            const [p1,p2]=await Promise.all([old.locator('svg').screenshot({animations:'disabled'}),link.locator('svg').screenshot({animations:'disabled'})]);
            assert.ok(p1.equals(p2),tag+' original artwork raster differs');
            comparisons++;
            await link.evaluate(el=>el.scrollIntoView({block:'center',inline:'center'}));
            // Hit-test the circle at center and near each edge, including the icon area rather than text.
            const points=await link.evaluate(el=>{
              const r=el.querySelector('svg').getBoundingClientRect(),l=el.getBoundingClientRect();
              const box=el.classList.contains('mobile-social-facebook')?l:r;
              return [[.5,.5],[.15,.5],[.85,.5],[.5,.15],[.5,.85]].map(([x,y])=>{
                const px=box.x+box.width*x,py=box.y+box.height*y;
                return {x:px,y:py,hit:document.elementFromPoint(px,py)?.closest('a')===el};
              });
            });
            assert.ok(points.every(p=>p.hit),tag+' full-icon hit target '+JSON.stringify(points));
            const p=points[1];
            const [popup]=await Promise.all([context.waitForEvent('page'),viewport.width<500?after.touchscreen.tap(p.x,p.y):after.mouse.click(p.x,p.y)]);
            await popup.waitForURL(url);assert.equal(popup.url(),url);assert.ok(after.url().includes(file+'.html'));await popup.close();clicks++;
            console.log('PASS', tag, 'unchanged icon appearance and full-area click into a new tab');
          }
        }catch(err){failures.push(tag+': '+err.message);console.error('FAIL',tag,err.message);}
      }
      await context.close();
    }
  }finally{await browser.close()}
  console.log(JSON.stringify({comparisons,clicks,failures},null,2));assert.equal(failures.length,0);assert.ok(clicks>=20);
})().catch(e=>{console.error(e);process.exitCode=1});
