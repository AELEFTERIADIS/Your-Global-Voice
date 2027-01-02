// Support-area preferences only. The permanent financial designation remains animal-welfare.
export const animalSupportAreas=Object.freeze([
 ['food-water','Food & Clean Water','food','#935321'],
 ['veterinary-care','Veterinary Care','medical','#b91c2c'],
 ['emergency-rescue','Emergency Rescue','emergency-medical','#d97706'],
 ['shelter-sanctuary','Shelter & Sanctuary','home','#238044'],
 ['rehabilitation','Rehabilitation','care','#b91c2c'],
 ['cruelty-prevention','Cruelty Prevention','shield','#935321'],
 ['wildlife-protection','Wildlife Protection','paw','#238044'],
 ['marine-animal-welfare','Marine Animal Welfare','fish','#1d6fb8'],
 ['education-awareness','Education & Awareness','book','#102b49'],
 ['advocacy-protection','Advocacy & Protection','scales','#935321'],
 ['most-needed','Where Support Is Most Needed','heart','#b91c2c']
].map(([id,name,icon,color])=>Object.freeze({id,name,icon,color})));
export function animalSupportArea(id){return animalSupportAreas.find(area=>area.id===id)||null;}
