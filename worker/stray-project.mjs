// Permanent accounting identities: display labels and the page URL may evolve.
export const strayProjectId='hope-for-stray-dogs-and-cats';
export const strayProjectTitle='Hope for Stray Dogs & Cats';
export const straySupportOptions=Object.freeze([
 {id:'stray-food-nutrition',name:'Food & Nutrition',icon:'food'},
 {id:'stray-clean-water',name:'Clean Water',icon:'water'},
 {id:'stray-veterinary-care',name:'Veterinary Care',icon:'medical'},
 {id:'stray-spay-neuter',name:'Spaying & Neutering',icon:'care'},
 {id:'stray-rescue-emergency',name:'Emergency Rescue',icon:'rescue'},
 {id:'stray-shelter-adoption',name:'Shelter & Adoption',icon:'home'},
 {id:strayProjectId,name:'Where Support Is Most Needed',icon:'heart'}
].map(Object.freeze));
export const strayDesignations=Object.freeze(straySupportOptions.map(option=>Object.freeze({id:option.id,kind:'project',causeId:'animal-welfare',name:option.id===strayProjectId?strayProjectTitle:strayProjectTitle+' — '+option.name,rootProjectId:strayProjectId,supportPurpose:option.name})));
