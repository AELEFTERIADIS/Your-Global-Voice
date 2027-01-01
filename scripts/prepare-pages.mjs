import { missionImages } from './mission-images.mjs';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const standalonePages = ['suggest-an-initiative.html','become-an-ambassador.html','partner-with-us.html','share-your-expertise.html','sponsor-a-project.html','start-a-fundraiser.html'];
export const pagesFiles = ['hope-for-stray-dogs-and-cats.html','volunteer.html','environmental-protection.html', 'animal-welfare.html', 'humanitarian.html', 'human-rights.html', 'andreas-elefteriadis.html', 'maximos-weimar.html', 'robert-shillenn.html', 'coming-soon.html', 'index.html', 'about.html', 'mission.html', 'purposes.html', 'projects.html', 'get-involved.html', 'donate.html', 'contact.html'];
export const assets = ['hope-stray-dogs-cats.webp','stray-project.css','stray-project.js','mobile-projects.css','mobile-projects.js','ambassador-options.js','partnership-options.js','expertise-options.js','fundraiser-options.js','sponsor-project.css','sponsor-project.js','sponsorship-options.js','volunteer.css','mobile-get-involved-scenery-extension.png','mobile-get-involved.css','mobile-get-involved.js','header-language.css','header-language.js','mobile-header-dividers.js','mobile-waves.css','donation-thank-you.html','donation-thank-you.css','donation-thank-you.js','donation-checkout.js','donation-intent.js','mobile-about.css','mobile-about.js','mobile-contact.css','mobile-contact.js','mobile-donate.css','mobile-donate.js','mobile-home-button-background.png','mobile-home.css','mobile-home.js','Your Global Voice_ A Voice for All.png','donate-corporate.js','donate-inkind.js','donate-bank.css','donate-bank.js','donate-mailing.css','donate-mailing.js','lucide-hand-heart-LICENSE.txt','donate-hero-clean-lettering-background.png','Alternative Giving and Shared Hope.png','Together We Create Hope.png','Give Hope_ A World of Change.png','donate-reference.css','donate-reference.js','contact-title-upright.png','contact-hero-refined.png','contact-country.js','contact-desktop-hero.css','Sunrise Nonprofit Contact Page.png','giv-serif-italic.ttf','get-involved-desktop.css', 'get-involved-expansion.js','giv-serif-regular.ttf','giv-serif-bold.ttf','giv-serif-bold-italic.ttf','giv-serif-LICENSE.txt','projects-grocery-background-extension.png','Warm Grocery Delivery at the Door.png','Our Voice Creates Change Footer.png','projects-invitation-background-mask.svg','projects-invitation-sunrise.png','projects-invitation-leaves.png','projects-invitation-giving-icon.png','projects-invitation-giving-soft-red.png','projects-invitation-community-icon.png','ccccccc.PNG','zzzzzzzzpng.png','Compassion in Action_ Four Causes.png','projects-desktop.css','Our Projects_ Compassion in Action (2).png','projects-closing-allura.ttf','projects-closing-font-license.txt','image  1.PNG','image 2.PNG','image 3.PNG','image 4.PNG','Our Projects_ Compassion in Action (1).png','projects-cards-wave.svg','projects-motto-wave.svg','projects-structure-wave.svg','environment-projects-panorama.png','for next  our projects.JPEG','box 1.JPEG','box 2.JPEG','box 3.JPEG','box 4.JPEG','environmental-protection.css','Your Global Voice_ Environmental Protection.png', 'home-frame.css', 'F3DD0B89-7B89-49E6-9ABE-704FBE41D499.JPEG','FF41928C-E0E7-46E8-9976-1B6857351736.PNG', 'contact-modal.js','contact-modal.css', 'animal-welfare.css','Animal Welfare_ Compassion in Action.png', 'humanitarian.css','Compassion Beyond Borders_ Humanitarian Relief.png', 'human-rights.js', 'human-rights.css', 'Human Rights and Dignity Nonprofit Poster.png', 'FB4FACEC-5020-4449-8B9B-A6A524186EE3.JPEG', 'xxxxxxxxxxxxxx.png', 'desktop-causes.css', 'Our Causes_ Compassion in Action.png', '123456789.png', 'C84CC7A1-DA96-47CA-B88D-67E57851C8D0.png', '2D800A7B-B42F-453F-9FEA-E8615115523D.jpeg', 'desktop-mission.css', '585C5709-9F99-450A-BC75-FF3237495E19.png', '41251AE2-36C7-4CCA-87DD-16804E860189.jpeg', 'home-hero-approved-divider.svg', 'leadership-biography.css', 'About Us_ Unity in Diversity (1).png', 'Your Global Voice — About Us123.png', 'Your Global Voice About Us.png', '479BC5DC-EFA1-48F7-849F-E25CB71E542D.png', 'desktop-about.css', 'desktop-about.js', 'desktop-about-hero.css', 'C74456AF-F38B-4398-AAD8-0F5E2803FC34.png', 'home-sidebar-refinement.css', 'desktop-home.css', 'BC7678D3-851B-4549-BF8C-D4BE0B43E533.png', 'desktop-header-condensed-bold.woff', 'desktop-header-font-license.txt', 'desktop-header.css', 'desktop-header.js', 'home-brand.css', 'home-sidebar.css', 'home-sidebar.js', 'donation-cause.css', 'donation-cause.js', 'home-causes.css', 'home-causes.js', 'What We Stand For_ Four Causes.png', 'A Shared Voice for a Better World Banner.png', 'home-hero.css', 'home-hero-landscape.webp', '0E3E8863-61DD-4871-976F-125EACDB2842.png', 'projects-hero-row-background.webp', 'projects-approach-paragraph-left.webp', 'projects-approach-mobile-edit.webp', 'coming-soon.css', 'coming-soon.js', 'projects-hero-slogan-repair.webp','projects-hero-compact.webp', 'projects-hero-nature-label.webp', 'projects-hero-value-labels.webp', 'Explore Our Impact Projects (1).png', 'projects-slogan-accent.svg', 'projects-title-accent.svg', 'projects-gold-wave.svg', 'projects.css', 'projects.js', 'projects-hero.js', 'DE95C446-F64B-4963-923B-8703F03269C5.png', '2E318DBA-71A7-4D42-9FC2-5E723868F9CC.png', 'C4112960-9D5E-444E-92F1-4F3CE664A3D6.png', '56EA6270-EEBB-4E87-A031-4D6FCC6D8A22.png', 'Get involved 2.png', 'Get involve Hero PNG.PNG', 'get-involved-hero.css', 'application.js', 'application.css', 'get involved 111.JPEG', '30D02897-5227-4D75-B420-B17C1E5737F6.jpeg', 'D9F50182-33A3-4256-A66C-C0ED63B26F1E.jpeg', 'CFA1FD8E-17F4-49FE-A5D8-4F97EBB1E587.png', 'YGV-Humanitarian-Aid.jpeg', '8C534551-DFAE-4F96-B226-14203E48BE5D.jpeg', '011A7EA4-9734-4150-A3F7-7694CB94F46D.jpeg', 'C877690E-4E12-4A62-BCE4-47A36456254D.png', 'Elderly Cleric in Embroidered Hat.png', 'E7F71712-32D1-43FE-BA18-618193E48BA8.png', 'about.js', 'about.css', '3F43F73B-C751-448D-AE01-2EFD16DF9F87.png', '76294CB8-5CC1-405F-92D0-03D3AFBEA081.png', ...missionImages.map(image => image.src), 'cinzel-regular.woff', 'garamond-regular.woff2', 'footer-font-licenses.txt', 'styles.css', 'mission.css', 'contact.css', 'contact.js', 'donate.css', 'donate.js', 'donation-globe.webp', 'paypal-logo.svg', 'amex-logo.svg', 'applepay-logo.svg', 'googlepay-logo.svg', 'link-logo.svg', 'visa-logo.svg', 'mastercard-logo.svg', 'discover-logo.svg', '603250A8-B1C4-4533-848C-4028A6E0AD49.png'];

export async function preparePages(destination, apiOrigin = process.env.CONTACT_API_ORIGIN || '') {
  if (apiOrigin) {
    const url = new URL(apiOrigin);
    if (url.protocol !== 'https:' || url.origin !== apiOrigin || !url.hostname.endsWith('.workers.dev')) throw new Error('Contact API must be an exact HTTPS workers.dev origin.');
  }
  // Refuse to overwrite an existing directory or user work.
  await mkdir(destination);
  for (const file of [...pagesFiles, ...standalonePages, ...assets]) {
    const source = new URL(`../public/${file}`, import.meta.url);
    if (file.endsWith('.html')) {
      let html = await readFile(source, 'utf8');
      const contact = ['suggest-an-initiative.html','become-an-ambassador.html','partner-with-us.html','share-your-expertise.html','start-a-fundraiser.html','sponsor-a-project.html','volunteer.html','contact.html', 'get-involved.html','animal-welfare.html','environmental-protection.html'].includes(file);
      const projects = file === 'projects.html';
      const donate = ['donate.html','donation-thank-you.html'].includes(file);
      const csp = `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; script-src 'self'${(contact || projects || donate) ? `; connect-src 'self'${apiOrigin ? " " + apiOrigin : ""}` : ''}`;
      html = html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${csp}">${(contact || projects) ? `\n  <meta name="ygv-hosting" content="static">${apiOrigin ? '\n  <meta name="ygv-contact-api" content="' + apiOrigin + '">' : ''}` : ''}`);
      if(donate&&apiOrigin==='https://ygvoice-contact.andyelft.workers.dev')html=html.replace('<head>','<head>\n  <meta name="ygv-donation-api" data-mode="live" content="https://ygvoice-contact.andyelft.workers.dev/api/donations">');
      await writeFile(resolve(destination, file), html);
    } else {
      await copyFile(source, resolve(destination, file));
    }
  }
  // Serve the independent volunteer page at /volunteer/ as well as its file URL.
  await mkdir(resolve(destination,'volunteer'));
  const volunteerHTML=await readFile(resolve(destination,'volunteer.html'),'utf8');
  await writeFile(resolve(destination,'volunteer','index.html'),volunteerHTML.replace(/\b(href|src|action)="([^"#:/][^"]*)"/g,(all,attr,value)=>value.startsWith('data:')?all:attr+'="../'+value+'"'));
  for(const page of ['suggest-an-initiative','become-an-ambassador','partner-with-us','sponsor-a-project','start-a-fundraiser','share-your-expertise']){
    await mkdir(resolve(destination,page));
    const html=await readFile(resolve(destination,page+'.html'),'utf8');
    await writeFile(resolve(destination,page,'index.html'),html.replace(/\b(href|src|action)="([^"]*)"/g,(all,attr,value)=>/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(value)?all:attr+'="../'+value+'"'));
  }
  // Publish the same Causes page at the explicitly requested URL as well.
  await copyFile(resolve(destination, 'purposes.html'), resolve(destination, 'causes.html'));
  await writeFile(resolve(destination, '.nojekyll'), '');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('Provide a new, empty output directory for the Pages artifact.');
  await preparePages(resolve(process.argv[2]));
  console.log('Prepared the static website artifact; no server files or credentials included.');
}
