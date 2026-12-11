// WebAudio synth blips only. No audio files.
let ctx = null, muted = false;
export function setMuted(v){ muted=!!v; }
export function isMuted(){ return muted; }
function ac(){
  if(!ctx){ try{ ctx = new (window.AudioContext||window.webkitAudioContext)(); }catch{ return null; } }
  if(ctx.state==='suspended') ctx.resume().catch(()=>{});
  return ctx;
}
function tone(f0,f1,dur,type='square',gain=0.08,when=0){
  if(muted) return; const c=ac(); if(!c) return;
  const t=c.currentTime+when, o=c.createOscillator(), g=c.createGain();
  o.type=type; o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(Math.max(30,f1),t+dur);
  g.gain.setValueAtTime(gain,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t+dur+0.02);
}
export const sfx = {
  fix(mult=1){ tone(520+mult*60, 920+mult*80, .12, 'square', .07); },
  golden(){ [660,880,1174].forEach((f,i)=>tone(f,f*1.3,.14,'triangle',.09,i*.07)); },
  wrong(){ tone(180,70,.18,'sawtooth',.09); },
  ship(){ tone(320,60,.35,'sawtooth',.11); },
  count(final=false){ tone(final?880:440, final?1320:440, final?.25:.12, 'square', .08); },
  crash(){ tone(400,40,.7,'sawtooth',.14); },
  ui(){ tone(700,700,.07,'square',.06); },
};
export function unlockAudio(){ ac(); }
