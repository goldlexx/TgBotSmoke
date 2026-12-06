// GENERATED from the approved catalogs and control commit; do not edit by hand.
const WHO='https://www.who.int/news-room/questions-and-answers/item/tobacco-health-benefits-of-smoking-cessation';
const NHS='https://www.nhs.uk/better-health/quit-smoking/ready-to-quit-smoking/what-could-happen-when-you-quit-smoking/';
const CDC='https://www.cdc.gov/tobacco/about/benefits-of-quitting.html';
const SLEEP='https://www.cdc.gov/tobacco/campaign/tips/quit-smoking/7-common-withdrawal-symptoms/index.html';
const TEETH='https://www.nhs.uk/better-health/quit-smoking/why-quit-smoking/understanding-the-true-impact-of-smoking/';
const GUMS='https://pubmed.ncbi.nlm.nih.gov/33298640/';
const NAILS='https://pmc.ncbi.nlm.nih.gov/articles/PMC8140692/';
export const sourceTitles={
  [WHO]:"WHO · What changes after quitting smoking",
  [NHS]:"NHS · Timelines and changes after quitting",
  [CDC]:"CDC · Benefits of quitting smoking",
  [SLEEP]:"CDC · Common symptoms of nicotine withdrawal",
  [TEETH]:"NHS · How smoking affects your teeth and health",
  [GUMS]:"Nakayama et al. · Study of periodontitis treatment",
  [NAILS]:"Nails in systemic disease · Clinical review"
};
const day=86400;
export const healthCards={
  pulse:["❤️ Heart rate","After your last cigarette, your heart rate starts to fall.",WHO,"The WHO gives this early timeframe as a guide for heart rate. The timer cannot tell you what your heart rate is.", "About 20 minutes"],
  smoke:["🌿 People around you","When you don't smoke, the people around you don't breathe in the smoke from your cigarettes.",CDC,"The benefit for those around you comes from reduced exposure to secondhand tobacco smoke."],
  co:["🩸 Carbon monoxide","After your last cigarette, the level of carbon monoxide in your blood decreases.",NHS,"The NHS describes a decrease in carbon monoxide levels within the first few hours. This is a measure of smoke exposure, not the amount of nicotine.", "First few hours"],
  taste:["🍎 Taste","Quitting smoking helps restore your sense of taste.",NHS,"The NHS gives an early timeframe as a guide for improved taste; how long it takes to notice changes varies from person to person.", "About 48 hours"],
  sleep:["🌙 Sleep","In the first few days after quitting, it can be harder to fall asleep or stay asleep without waking up.",SLEEP,"The CDC describes temporary sleep difficulties during nicotine withdrawal. If they concern you, it's worth discussing them with a doctor.", "First few days"],
  teeth:["🦷 Teeth","Without cigarettes, your teeth are no longer stained by your tobacco smoke.",TEETH,"Existing enamel staining does not disappear on its own simply because you stop smoking."],
  breath:["🫁 Breathing","Quitting smoking helps relax the bronchial tubes and ease breathing.",NHS,"The NHS links this to the relaxation of the bronchial tubes. The hours given are a guide, not a timeframe for full recovery.", "About 72 hours"],
  smell:["👃 Sense of smell","Quitting smoking helps restore your sense of smell.",NHS,"The NHS guide describes taste and smell together; the time it takes to notice changes varies from person to person.", "About 48 hours"],
  vessels:["❤️ Circulation","Quitting smoking helps improve circulation as early as the first few weeks.",WHO,"The WHO gives a time range for improved circulation after quitting. Reaching that timeframe is not a measure of the condition of your blood vessels.", "2–12 weeks"],
  activity:["🚶 Stamina","Quitting smoking improves circulation and helps make walking and everyday physical activity easier.",NHS,"The NHS explains this in terms of improved blood flow to the heart and muscles. How you feel also depends on other factors.", "2–12 weeks"],
  energy:["⚡ Energy","Quitting smoking helps your body regain its strength.",NHS,"The NHS describes early improvements in how you feel after quitting. This timeframe is not used to assess fatigue.", "First few weeks"],
  cough:["🫁 Cough and shortness of breath","Quitting smoking reduces airway irritation and helps reduce coughing and shortness of breath.",CDC,"The CDC describes a general time range for a decrease in respiratory symptoms. This timeframe does not mean that persistent symptoms should go away on their own.", "1–12 months"],
  gums:["🦷 Gums","Quitting smoking improves the effectiveness of gum and periodontitis treatment.",GUMS,"In the prospective study, patients received periodontal treatment. Its results do not establish a timeframe for gum recovery."],
  nails:["✋ Nails","If tobacco has stained your nails, an unstained area appears as they grow in the absence of further smoke exposure.",NAILS,"The review describes how the color changes as the nail grows out. You cannot tell how long someone has been smoke-free from the appearance of their nails."],
  asthma:["🫁 Asthma","For people with asthma, quitting smoking helps improve lung function and control symptoms.",CDC,"The CDC describes the benefits of quitting for lung function and symptoms. Changes to prescribed treatment are made together with your doctor."],
  heart:["❤️ Heart attack risk","Some time after quitting, the risk of a heart attack decreases noticeably.",CDC,"The CDC describes how the risk changes after quitting. This does not mean that the risk of a heart attack disappears.", "1–2 years"],
  coronary:["❤️ Heart and blood vessels","Over several years, quitting smoking noticeably reduces the excess risk of coronary heart disease.",CDC,"The CDC estimates that the excess risk decreases by about half within this range.", "3–6 years"],
  lung:["🫁 Lung cancer risk","With long-term smoking cessation, the excess risk of lung cancer decreases.",CDC,"The CDC estimates that the excess risk decreases by about half. This is a population-level estimate.", "10–15 years"],
  bladder:["🌿 Long-term benefits","Over time, quitting smoking reduces the risk of bladder cancer.",CDC,"This effect is among the long-term benefits. Individual risk also depends on other factors.", "Long term"]
};

export const stages=[
  [1200,"About 20 minutes","Your heart rate starts to fall after your last cigarette.",['pulse']],
  [8*3600,"First few hours","About 8 hours is an approximate timeframe for a decrease in blood carbon monoxide levels.",['co']],
  [2*day,"First few days (2–7 days)","Quitting smoking helps restore your senses of taste and smell and helps you breathe more easily.",['taste','smell','breath','teeth','sleep']],
  [7*day,"1–2 weeks","After the first week without cigarettes, recovery of your sense of taste, sense of smell, and breathing continues.",['taste','smell','breath','energy']],
  [14*day,"2–12 weeks","Circulation improves, making walking and everyday physical activity easier for your body.",['vessels','activity','breath','energy']],
  [30*day,"1–12 months","Coughing and shortness of breath gradually ease.",['cough','gums','nails','asthma']],
  [365*day,"1–2 years","The risk of a heart attack decreases noticeably.",['heart']],
  [3*365*day,"3–6 years","The excess risk of coronary heart disease decreases by about half.",['coronary']],
  [10*365*day,"10 years and beyond","After 10–15 years, the excess risk of lung cancer decreases by about half.",['lung','bladder']]
];

const pools=[
  ['co','teeth','pulse','taste','sleep','smoke'],
  ['breath','smell','activity','vessels','energy'],
  ['nails','cough','gums','heart','coronary','lung','bladder','asthma']
];
export function dailyFact(seconds,localDay,id) {
  const pool=pools[seconds>=30*day?2:seconds>=7*day?1:0];
  const index=Math.floor(Date.parse(localDay)/86400000)+719163+id;
  return pool[((index%pool.length)+pool.length)%pool.length];
}

export const currentStage=seconds=>stages.findLastIndex(([at])=>seconds>=at);
export const healthNote="Recovery rates vary from person to person. The stages reflect how long you've been without cigarettes, not the condition of your body.";
export const generalSources=`<a href="${WHO}">WHO · Benefits of quitting</a>\n<a href="${NHS}">NHS · Recovery stages</a>\n<a href="${CDC}">CDC · Long-term changes</a>`;
export const stageCards=(index,limit)=>stages[index][3].slice(0,limit).map(key=>{
  const [label,text]=healthCards[key];
  return `<b>${label}</b>\n${text}`;
});
export function healthReport(seconds,duration) {
  const index=currentStage(seconds),stage=stages[index],next=stages[index+1];
  return ["🫁 <b>Physical recovery</b>",`<b>${duration} without cigarettes</b>`,
    ...(stage?.[0]===14*day?[`You're in week ${Math.floor(seconds/(7*day))+1} of your journey.`]:[]),
    `📍 <b>Current period · ${stage?.[1]??"First few minutes"}</b>`,...(stage?stageCards(index,3):[]),
    ...(next?[`🔭 <b>Next recovery timeframe · ${next[1]}</b>\n${next[2]}`]:[]),healthNote].join('\n\n');
}
