const S=[
[1,"Marc Marquez",93,"ES","Ducati Lenovo Team","Ducati",459],
[2,"Marco Bezzecchi",72,"IT","Aprilia Racing","Aprilia",419],
[3,"Jorge Martin",89,"ES","Aprilia Racing","Aprilia",416],
[4,"Pedro Acosta",37,"ES","Red Bull KTM Factory Racing","KTM",334],
[5,"Ai Ogura",79,"JP","Trackhouse MotoGP Team","Aprilia",325],
[6,"Fabio Di Giannantonio",49,"IT","Pertamina Enduro VR46","Ducati",310],
[7,"Raul Fernandez",25,"ES","Trackhouse MotoGP Team","Aprilia",308],
[8,"Alex Marquez",73,"ES","BK8 Gresini Racing","Ducati",208],
[9,"Francesco Bagnaia",63,"IT","Ducati Lenovo Team","Ducati",173],
[10,"Enea Bastianini",23,"IT","Red Bull KTM Tech3","KTM",167],
[11,"Fermin Aldeguer",54,"ES","BK8 Gresini Racing","Ducati",148],
[12,"Brad Binder",33,"ZA","Red Bull KTM Factory Racing","KTM",129],
[13,"Luca Marini",10,"IT","Honda HRC Castrol","Honda",125],
[14,"Fabio Quartararo",20,"FR","Monster Energy Yamaha","Yamaha",87],
[15,"Diogo Moreira",null,"BR","Pro Honda LCR","Honda",82],
[16,"Franco Morbidelli",21,"IT","Pertamina Enduro VR46","Ducati",71],
[17,"Johann Zarco",5,"FR","Castrol Honda LCR","Honda",66],
[18,"Joan Mir",36,"ES","Honda HRC Castrol","Honda",39],
[19,"Jack Miller",43,"AU","Prima Pramac Yamaha","Yamaha",34],
[20,"Alex Rins",42,"ES","Monster Energy Yamaha","Yamaha",31],
[21,"Iker Lecuona",null,"ES","Ducati Lenovo Team","Ducati",25],
[22,"Toprak Razgatlioglu",7,"TR","Prima Pramac Yamaha","Yamaha",18],
[23,"Maverick Viñales",12,"ES","Red Bull KTM Tech3","KTM",17],
[24,"Pol Espargaro",null,"ES","Red Bull KTM Tech3","KTM",11],
[25,"Augusto Fernandez",null,"ES","Yamaha Factory Racing","Yamaha",6],
[26,"Somkiat Chantra",null,"TH","Honda HRC Castrol","Honda",3],
[27,"Takaaki Nakagami",null,"JP","Honda HRC","Honda",3],
[28,"Jake Dixon",null,"GB","Honda HRC Castrol","Honda",2]
].map(([pos,name,number,country,team,bike,points])=>({pos,name,number,country,team,bike,points}));
const C=[
["Thaïlande","Chang International Circuit","TH","2027-03-07"],["Qatar","Lusail International Circuit","QA","2027-03-14"],
["Brésil","Autódromo Ayrton Senna, Goiânia","BR","2027-04-04"],["Argentine","Autódromo Oscar y Juan Gálvez","AR","2027-04-11"],
["Amériques","Circuit of the Americas","US","2027-04-25"],["Espagne","Circuito de Jerez","ES","2027-05-09"],
["France","Le Mans","FR","2027-05-16"],["Italie","Mugello","IT","2027-05-30"],["Catalogne","Barcelona-Catalunya","ES","2027-06-13"],
["Pays-Bas","TT Circuit Assen","NL","2027-06-27"],["Allemagne","Sachsenring","DE","2027-07-11"],["Tchéquie","Brno","CZ","2027-07-18"],
["Grande-Bretagne","Silverstone","GB","2027-08-15"],["Autriche","Red Bull Ring","AT","2027-08-29"],["Saint-Marin","Misano","SM","2027-09-12"],
["Aragon","MotorLand Aragón","ES","2027-09-19"],["Portugal","Portimão","PT","2027-10-03"],["Japon","Mobility Resort Motegi","JP","2027-10-17"],
["Malaisie","Sepang","MY","2027-10-24"],["Indonésie","Mandalika","ID","2027-10-31"],["Australie","Adelaide Street Circuit","AU","2027-11-14"],
["Valence","Circuit Ricardo Tormo","ES","2027-11-28"]
].map(([name,circuit,country,d],i)=>{const end=new Date(d+"T14:00:00Z");const start=new Date(end-2*864e5);
return {round:i+1,name:"GP "+(/^[AEIOU]/.test(name)?"d'":"de ")+name,circuit,country,dateStart:start.toISOString(),dateEnd:end.toISOString(),status:"upcoming"}});
const now=new Date().toISOString();
const data={updatedAt:now,source:"seed",season:{year:2026,finished:true,label:"Saison 2026 terminée"},calendar:{year:2027,events:C},
categories:{MotoGP:{standings:S,lastRace:null},Moto2:{standings:[
 {pos:1,name:"Manuel Gonzalez",number:18,country:"ES",team:"Liqui Moly Dynavolt Intact GP",bike:"Kalex",points:297.5},
 {pos:2,name:"Izan Guevara",number:null,country:"ES",team:"Blu Cru Pramac Yamaha Moto2",bike:"Boscoscuro",points:295},
 {pos:3,name:"Ivan Ortola",number:null,country:"ES",team:"QJMotor - MSI",bike:"Kalex",points:230.5}],
 lastRace:{id:"seed-m2-val26",name:"Grand Prix de Valence",circuit:"Circuit Ricardo Tormo",country:"ES",date:"2026-11-29T11:15:00Z",podium:[
 {pos:1,name:"Senna Agius",number:81,country:"AU",team:"Liqui Moly Dynavolt Intact GP",time:"34'09.493"},
 {pos:2,name:"Alex Escrig",number:null,country:"ES",team:"Klint Racing Team",time:"+2.157"},
 {pos:3,name:"Collin Veijer",number:null,country:"NL",team:"Red Bull KTM Ajo",time:"+4.908"}]}},
Moto3:{standings:[
 {pos:1,name:"Maximo Quiles",number:null,country:"ES",team:"CFMoto Gaviota Aspar Team",bike:"KTM",points:433},
 {pos:2,name:"David Almansa",number:22,country:"ES",team:"Liqui Moly Dynavolt Intact GP",bike:"KTM",points:291},
 {pos:3,name:"Alvaro Carpe",number:83,country:"ES",team:"Red Bull KTM Ajo",bike:"KTM",points:244},
 {pos:4,name:"Brian Uriarte",number:null,country:"ES",team:"Red Bull KTM Ajo",bike:"KTM",points:230}],
 lastRace:{id:"seed-m3-val26",name:"Grand Prix de Valence",circuit:"Circuit Ricardo Tormo",country:"ES",date:"2026-11-29T10:00:00Z",podium:[
 {pos:1,name:"David Almansa",number:22,country:"ES",team:"Liqui Moly Dynavolt Intact GP",time:"32'36.808"},
 {pos:2,name:"Alvaro Carpe",number:83,country:"ES",team:"Red Bull KTM Ajo",time:"+0.337"},
 {pos:3,name:"Maximo Quiles",number:null,country:"ES",team:"CFMoto Gaviota Aspar Team",time:"+0.386"}]}}},
live:{active:false},
feed:[
{id:"seed-cal27",ts:"2026-09-25T10:00:00Z",type:"info",category:"MotoGP",title:"Calendrier 2027 dévoilé",text:"22 Grands Prix, nouvelle ère 850 cc avec Pirelli : Buenos Aires et Adelaide font leur entrée."},
{id:"seed-champ",ts:"2026-11-29T15:00:00Z",type:"champion",category:"MotoGP",title:"Marc Márquez champion du monde 2026",text:"Le pilote Ducati termine avec 40 points d'avance après avoir comblé un retard record de 102 points."},
{id:"seed-p2",ts:"2026-11-29T15:05:00Z",type:"leader",category:"MotoGP",title:"Bezzecchi vice-champion",text:"Marco Bezzecchi devance son coéquipier Aprilia Jorge Martín de 3 points pour la 2e place."},
{id:"seed-m2champ",ts:"2026-11-29T12:00:00Z",type:"champion",category:"Moto2",title:"Manuel González champion du monde Moto2 2026",text:"Titre décroché à Valence avec 2,5 points d'avance sur Izan Guevara, le plus petit écart de l'histoire de la Moto2."},
{id:"seed-m3champ",ts:"2026-11-29T11:00:00Z",type:"champion",category:"Moto3",title:"Máximo Quiles champion du monde Moto3 2026",text:"Saison record conclue avec 433 points et un podium à Valence."},
{id:"seed-cons",ts:"2026-11-29T15:10:00Z",type:"win",category:"MotoGP",title:"Aprilia sacré chez les constructeurs",text:"Aprilia remporte le titre constructeurs 2026, en plus du titre équipes décroché à Portimão."}
].reverse()};
process.stdout.write(JSON.stringify(data,null,1));
