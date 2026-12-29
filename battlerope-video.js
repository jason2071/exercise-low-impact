(function(){
'use strict';

const el=id=>document.getElementById(id);
const player=el('player');
const roundsSelect=el('video-rounds');
const restInput=el('video-rest');
const restValueEl=el('video-rest-value');
const totalsEl=el('video-totals');
const toggleBtn=el('video-toggle');
const muteBtn=el('video-mute');
const resetBtn=el('video-reset');
const theaterBtn=el('video-theater');
const roundEl=el('video-round');
const roundTotalEl=el('video-round-total');
const phaseEl=el('video-phase');
const remainingEl=el('video-remaining');
const progressEl=el('video-progress-fill');
const metaEl=el('video-meta');
const statusEl=el('video-status');
const restOverlay=el('video-rest-overlay');
const restCountEl=el('video-rest-count');
const restNextEl=el('video-rest-next');

const ALLOWED_ROUNDS=[3,4,5];
const DEFAULT_ROUNDS=3;
const FALLBACK_DURATION=241.46;
const MIN_REST=45;
const MAX_REST=60;
const REST_STEP=5;
const DEFAULT_REST=45;
const ROUNDS_STORAGE_KEY='battlerope-video-rounds';
const REST_STORAGE_KEY='battlerope-video-rest';
const MUTE_STORAGE_KEY='battlerope-video-muted';
const VIDEO_FILE='videos/battle-ropes.mp4';

function readStoredNumber(key){
 try{
  const raw=window.localStorage.getItem(key);
  if(raw===null||raw==='')return null;
  const value=Number(raw);
  return Number.isFinite(value)?value:null;
 }catch(e){return null;}
}

function saveStoredNumber(key,value){
 try{window.localStorage.setItem(key,String(value));}catch(e){}
}

function clampRest(value){
 if(!Number.isFinite(value))return DEFAULT_REST;
 const snapped=Math.round(value/REST_STEP)*REST_STEP;
 return Math.min(MAX_REST,Math.max(MIN_REST,snapped));
}

const savedRounds=Number(new URLSearchParams(window.location.search).get('rounds'));
const storedRounds=readStoredNumber(ROUNDS_STORAGE_KEY);
let targetRounds=ALLOWED_ROUNDS.includes(savedRounds)?savedRounds:ALLOWED_ROUNDS.includes(storedRounds)?storedRounds:DEFAULT_ROUNDS;
let restSeconds=clampRest(readStoredNumber(REST_STORAGE_KEY));
let currentRound=1;
let finished=false;
let duration=player.duration>0&&Number.isFinite(player.duration)?player.duration:FALLBACK_DURATION;
let wakeLock=null;
let errorMessage='';
let resting=false;
let restRemaining=0;
let restDeadline=0;
let restInterval=null;

roundsSelect.value=String(targetRounds);
restInput.value=String(restSeconds);
saveStoredNumber(ROUNDS_STORAGE_KEY,targetRounds);
saveStoredNumber(REST_STORAGE_KEY,restSeconds);

function setText(node,text){
 if(node.textContent!==text)node.textContent=text;
}

function formatTime(seconds){
 const total=Math.max(0,Math.round(seconds));
 const minutes=Math.floor(total/60);
 return minutes+':'+String(total%60).padStart(2,'0');
}

function formatDuration(seconds){
 const total=Math.max(0,Math.round(seconds));
 const minutes=Math.floor(total/60);
 const rest=total%60;
 return minutes+' นาที'+(rest?' '+rest+' วินาที':'');
}

function totalSecondsFor(rounds,rest){return rounds*duration+(rounds-1)*rest;}
function totalSeconds(){return totalSecondsFor(targetRounds,restSeconds);}

function elapsedSeconds(){
 if(finished)return totalSeconds();
 if(resting){
  const restDone=Math.max(0,Math.min(restSeconds,restSeconds-restRemaining));
  return currentRound*duration+(currentRound-1)*restSeconds+restDone;
 }
 const doneRounds=currentRound-1;
 return doneRounds*(duration+restSeconds)+Math.min(Math.max(0,player.currentTime||0),duration);
}

function hasStarted(){return resting||currentRound>1||finished||(player.currentTime||0)>0.05||!player.paused;}
function isPlaying(){return !player.paused&&!player.ended&&!finished;}

function updateRestLabel(){
 const value=clampRest(Number(restInput.value));
 restValueEl.value=value+' วินาที';
 setText(restValueEl,value+' วินาที');
 restInput.setAttribute('aria-valuetext',value+' วินาที');
}

function updateMeta(){
 setText(metaEl,'รวม '+targetRounds+' รอบ · พักรอบละ '+restSeconds+' วินาที · ประมาณ '+formatDuration(totalSeconds()));
 const totals=ALLOWED_ROUNDS.map(rounds=>rounds+' รอบ '+formatTime(totalSecondsFor(rounds,restSeconds))).join(' · ');
 setText(totalsEl,totals+' (พัก '+restSeconds+' วินาที)');
}

function render(){
 const total=totalSeconds();
 const started=hasStarted();
 const playing=isPlaying();
 if(finished){
  setText(roundEl,String(targetRounds));
  setText(roundTotalEl,'/ '+targetRounds);
  setText(remainingEl,'0:00');
  progressEl.style.width='100%';
  setText(phaseEl,'เล่นครบแล้ว');
  setText(toggleBtn,'↻ เล่นอีกครั้ง');
 }else{
  setText(roundEl,String(currentRound));
  setText(roundTotalEl,'/ '+targetRounds);
  const elapsed=elapsedSeconds();
  setText(remainingEl,formatTime(total-elapsed));
  progressEl.style.width=(100*Math.min(1,Math.max(0,elapsed/total)))+'%';
  if(resting){
   setText(phaseEl,'พัก '+restSeconds+' วินาที');
   setText(toggleBtn,'⏭ ข้ามการพัก');
  }else{
   setText(phaseEl,playing?'กำลังเล่น':started?'หยุดชั่วคราว':'พร้อมเริ่ม');
   setText(toggleBtn,playing?'⏸ หยุดชั่วคราว':started?'▶ ทำต่อ':'▶ เริ่ม');
  }
 }
 if(resting&&!finished){
  restOverlay.hidden=false;
  setText(restCountEl,String(Math.max(0,Math.ceil(restRemaining))));
  setText(restNextEl,'รอบที่ '+(currentRound+1)+' / '+targetRounds);
 }else{
  restOverlay.hidden=true;
 }
 if(finished){
  setText(statusEl,'ครบ '+targetRounds+' รอบแล้ว เยี่ยมเลย!');
  statusEl.hidden=false;
 }else if(resting){
  setText(statusEl,'เริ่มรอบที่ '+(currentRound+1)+' ในอีก '+Math.max(0,Math.ceil(restRemaining))+' วินาที');
  statusEl.hidden=false;
 }else if(errorMessage){
  setText(statusEl,errorMessage);
  statusEl.hidden=false;
 }else{
  setText(statusEl,'');
  statusEl.hidden=true;
 }
}

function releaseWakeLock(){
 if(wakeLock){try{wakeLock.release();}catch(e){}wakeLock=null;}
}

async function requestWakeLock(){
 if(document.hidden||wakeLock)return;
 try{
  if('wakeLock' in navigator){
   wakeLock=await navigator.wakeLock.request('screen');
   wakeLock.addEventListener('release',()=>{wakeLock=null;});
  }
 }catch(e){}
}

function clearRestTimer(){
 if(restInterval){clearInterval(restInterval);restInterval=null;}
}

function startNextRound(){
 resting=false;
 restRemaining=0;
 currentRound++;
 errorMessage='';
 try{player.currentTime=0;}catch(e){}
 render();
 const promise=player.play();
 if(promise&&promise.catch)promise.catch(()=>{render();});
}

function finishRest(){
 clearRestTimer();
 if(!resting)return;
 startNextRound();
}

function tickRest(){
 restRemaining=Math.max(0,(restDeadline-performance.now())/1000);
 if(restRemaining<=0){finishRest();return;}
 render();
}

function startRest(){
 clearRestTimer();
 resting=true;
 restRemaining=restSeconds;
 restDeadline=performance.now()+restSeconds*1000;
 errorMessage='';
 releaseWakeLock();
 restInterval=setInterval(tickRest,200);
 render();
}

function resetState(pausePlayback){
 clearRestTimer();
 resting=false;
 restRemaining=0;
 if(pausePlayback&&!player.paused)player.pause();
 try{player.currentTime=0;}catch(e){}
 currentRound=1;
 finished=false;
 errorMessage='';
 releaseWakeLock();
 render();
}

function startPlayback(){
 if(finished)resetState(false);
 errorMessage='';
 render();
 const promise=player.play();
 if(promise&&promise.catch){
  promise.catch(()=>{
   errorMessage='เล่นวิดีโอไม่สำเร็จ — ลองกดปุ่มเล่นบนตัววิดีโอ หรือตรวจสอบไฟล์ '+VIDEO_FILE;
   render();
  });
 }
}

toggleBtn.addEventListener('click',()=>{
 if(resting){finishRest();return;}
 if(isPlaying()){player.pause();return;}
 startPlayback();
});

resetBtn.addEventListener('click',()=>{resetState(true);});

function setTheater(active){
 document.body.classList.toggle('theater',active);
 theaterBtn.setAttribute('aria-pressed',String(active));
 theaterBtn.textContent=active?'✕ ออกโหมด theater':'🎭 โหมด theater';
}
theaterBtn.addEventListener('click',()=>{
 setTheater(!document.body.classList.contains('theater'));
});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&document.body.classList.contains('theater'))setTheater(false);
});

function readSavedMute(){
 try{return window.localStorage.getItem(MUTE_STORAGE_KEY)==='1';}catch(e){return false;}
}
function saveMute(muted){
 try{window.localStorage.setItem(MUTE_STORAGE_KEY,muted?'1':'0');}catch(e){}
}
function renderMute(){
 const muted=player.muted;
 const label=muted?'เปิดเสียง':'ปิดเสียง';
 muteBtn.textContent=(muted?'🔊 ':'🔇 ')+label;
 muteBtn.title=label;
 muteBtn.setAttribute('aria-label',label);
}
muteBtn.addEventListener('click',()=>{
 player.muted=!player.muted;
 saveMute(player.muted);
 renderMute();
});
player.addEventListener('volumechange',()=>{
 saveMute(player.muted);
 renderMute();
});
player.muted=readSavedMute();
renderMute();

roundsSelect.addEventListener('change',()=>{
 const next=Number(roundsSelect.value);
 if(!ALLOWED_ROUNDS.includes(next)){
  roundsSelect.value=String(targetRounds);
  return;
 }
 if(hasStarted()&&!window.confirm('เปลี่ยนจำนวนรอบและเริ่มเล่นใหม่หรือไม่?')){
  roundsSelect.value=String(targetRounds);
  return;
 }
 targetRounds=next;
 saveStoredNumber(ROUNDS_STORAGE_KEY,targetRounds);
 try{
  const url=new URL(window.location.href);
  url.searchParams.set('rounds',String(targetRounds));
  window.history.replaceState(null,'',url.href);
 }catch(e){}
 resetState(true);
 updateMeta();
});

restInput.addEventListener('input',updateRestLabel);
restInput.addEventListener('change',()=>{
 const next=clampRest(Number(restInput.value));
 if(next===restSeconds){
  restInput.value=String(restSeconds);
  updateRestLabel();
  return;
 }
 if(hasStarted()&&!window.confirm('เปลี่ยนเวลาพักและเริ่มเล่นใหม่หรือไม่?')){
  restInput.value=String(restSeconds);
  updateRestLabel();
  return;
 }
 restSeconds=next;
 restInput.value=String(restSeconds);
 saveStoredNumber(REST_STORAGE_KEY,restSeconds);
 updateRestLabel();
 resetState(true);
 updateMeta();
});

player.addEventListener('loadedmetadata',()=>{
 if(Number.isFinite(player.duration)&&player.duration>0){duration=player.duration;updateMeta();render();}
});
player.addEventListener('durationchange',()=>{
 if(Number.isFinite(player.duration)&&player.duration>0){duration=player.duration;updateMeta();render();}
});
player.addEventListener('play',()=>{errorMessage='';requestWakeLock();render();});
player.addEventListener('playing',()=>{errorMessage='';render();});
player.addEventListener('pause',()=>{releaseWakeLock();render();});
player.addEventListener('timeupdate',render);
player.addEventListener('ended',()=>{
 if(finished||resting)return;
 if(currentRound<targetRounds){
  startRest();
 }else{
  finished=true;
  releaseWakeLock();
  render();
 }
});
player.addEventListener('error',()=>{
 errorMessage='ไม่สามารถเล่นไฟล์วิดีโอได้ในเบราว์เซอร์นี้ — ลองใช้ Chrome/Edge เวอร์ชันล่าสุด หรือเปิดไฟล์ '+VIDEO_FILE+' โดยตรง';
 render();
});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return;
 if(resting&&performance.now()>=restDeadline){finishRest();return;}
 if(isPlaying()&&!wakeLock)requestWakeLock();
});

if(player.readyState>=1&&Number.isFinite(player.duration)&&player.duration>0)duration=player.duration;
updateRestLabel();
updateMeta();
render();
})();
