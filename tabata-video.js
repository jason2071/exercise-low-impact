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

const ALLOWED_ROUNDS=[4,6,8,10];
const FALLBACK_DURATION=240;
const MUTE_STORAGE_KEY='tabata-video-muted';

const savedRounds=Number(new URLSearchParams(window.location.search).get('rounds'));
let targetRounds=ALLOWED_ROUNDS.includes(savedRounds)?savedRounds:6;
let currentRound=1;
let finished=false;
let duration=player.duration>0&&Number.isFinite(player.duration)?player.duration:FALLBACK_DURATION;
let wakeLock=null;
let errorMessage='';

roundsSelect.value=String(targetRounds);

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

function totalSeconds(){return targetRounds*duration;}
function elapsedSeconds(){return (currentRound-1)*duration+Math.min(Math.max(0,player.currentTime||0),duration);}
function hasStarted(){return currentRound>1||finished||(player.currentTime||0)>0.05||!player.paused;}
function isPlaying(){return !player.paused&&!player.ended&&!finished;}

function updateMeta(){
 metaEl.textContent='รวม '+targetRounds+' รอบ · ประมาณ '+formatDuration(totalSeconds());
}

function render(){
 const total=totalSeconds();
 const started=hasStarted();
 const playing=isPlaying();
 if(finished){
  roundEl.textContent=String(targetRounds);
  roundTotalEl.textContent='/ '+targetRounds;
  remainingEl.textContent='0:00';
  progressEl.style.width='100%';
  phaseEl.textContent='เล่นครบแล้ว';
  toggleBtn.textContent='↻ เล่นอีกครั้ง';
 }else{
  roundEl.textContent=String(currentRound);
  roundTotalEl.textContent='/ '+targetRounds;
  remainingEl.textContent=formatTime(total-elapsedSeconds());
  progressEl.style.width=(100*Math.min(1,Math.max(0,elapsedSeconds()/total)))+'%';
  phaseEl.textContent=playing?'กำลังเล่น':started?'หยุดชั่วคราว':'พร้อมเริ่ม';
  toggleBtn.textContent=playing?'⏸ หยุดชั่วคราว':started?'▶ ทำต่อ':'▶ เริ่ม';
 }
 if(finished){
  statusEl.textContent='ครบ '+targetRounds+' รอบแล้ว เยี่ยมเลย!';
  statusEl.hidden=false;
 }else if(errorMessage){
  statusEl.textContent=errorMessage;
  statusEl.hidden=false;
 }else{
  statusEl.textContent='';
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

function resetState(pausePlayback){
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
 if(finished)return;
 if(currentRound<targetRounds){
  currentRound++;
  errorMessage='';
  try{player.currentTime=0;}catch(e){}
  render();
  const promise=player.play();
  if(promise&&promise.catch)promise.catch(()=>{render();});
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
 if(!document.hidden&&isPlaying()&&!wakeLock)requestWakeLock();
});

if(player.readyState>=1&&Number.isFinite(player.duration)&&player.duration>0)duration=player.duration;
updateMeta();
render();
})();
