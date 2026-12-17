(function(){
'use strict';

const el=id=>document.getElementById(id);
const player=el('player');
const roundsSelect=el('video-rounds');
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

const ALLOWED_ROUNDS=[4,6,8,10];
const FALLBACK_DURATION=240;
const REST_SECONDS=30;
const MUTE_STORAGE_KEY='tabata-video-muted';

const savedRounds=Number(new URLSearchParams(window.location.search).get('rounds'));
let targetRounds=ALLOWED_ROUNDS.includes(savedRounds)?savedRounds:6;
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

function totalSeconds(){return targetRounds*duration+(targetRounds-1)*REST_SECONDS;}

function elapsedSeconds(){
 if(finished)return totalSeconds();
 if(resting){
  const restDone=Math.max(0,Math.min(REST_SECONDS,REST_SECONDS-restRemaining));
  return currentRound*duration+(currentRound-1)*REST_SECONDS+restDone;
 }
 const doneRounds=currentRound-1;
 return doneRounds*(duration+REST_SECONDS)+Math.min(Math.max(0,player.currentTime||0),duration);
}

function hasStarted(){return resting||currentRound>1||finished||(player.currentTime||0)>0.05||!player.paused;}
function isPlaying(){return !player.paused&&!player.ended&&!finished;}

function updateMeta(){
 setText(metaEl,'รวม '+targetRounds+' รอบ · ประมาณ '+formatDuration(totalSeconds())+' (รวมพักระหว่างรอบ)');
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
   setText(phaseEl,'พัก '+REST_SECONDS+' วินาที');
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
 restRemaining=REST_SECONDS;
 restDeadline=performance.now()+REST_SECONDS*1000;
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
   errorMessage='เล่นวิดีโอไม่สำเร็จ — ลองกดปุ่มเล่นบนตัววิดีโอ หรือตรวจสอบไฟล์ videos/tabata.mp4';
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
 try{
  const url=new URL(window.location.href);
  url.searchParams.set('rounds',String(targetRounds));
  window.history.replaceState(null,'',url.href);
 }catch(e){}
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
 errorMessage='ไม่สามารถเล่นไฟล์วิดีโอได้ในเบราว์เซอร์นี้ — ลองใช้ Chrome/Edge เวอร์ชันล่าสุด หรือเปิดไฟล์ videos/tabata.mp4 โดยตรง';
 render();
});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return;
 if(resting&&performance.now()>=restDeadline){finishRest();return;}
 if(isPlaying()&&!wakeLock)requestWakeLock();
});

if(player.readyState>=1&&Number.isFinite(player.duration)&&player.duration>0)duration=player.duration;
updateMeta();
render();
})();
