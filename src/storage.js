import { BOARD_KEY, parseBoard, serializeBoard } from './core/leaderboard.js';
export function loadBoard(){
  try{ return parseBoard(localStorage.getItem(BOARD_KEY)); }catch{ return []; }
}
export function saveBoard(board){
  try{ localStorage.setItem(BOARD_KEY, serializeBoard(board)); }catch{}
}
export function clearBoard(){ try{ localStorage.removeItem(BOARD_KEY); }catch{} }
export function onBoardChange(cb){
  window.addEventListener('storage', (e)=>{ if(e.key===BOARD_KEY) cb(loadBoard()); });
}
