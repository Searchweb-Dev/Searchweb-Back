/**
 * <head> 인라인 스크립트 (설계 3.4절 1번)
 * - 첫 그리기 전에 실행: 공개 주소 언어와 저장값이 다르면 대응 주소로 location.replace(쿼리·# 유지)
 * - 아니면 html lang을 결정 언어로 바꾼다.
 * - config.ts와 같은 규칙. 전역 이름(location·localStorage·navigator·document)만 쓴다.
 */
import { LOCALE_STORAGE_KEY, PUBLIC_PATH_PAIRS } from './config';

export function buildBootScript(): string {
  const pairs = JSON.stringify(PUBLIC_PATH_PAIRS);
  const key = JSON.stringify(LOCALE_STORAGE_KEY);
  return `(function(){try{
var s=null;try{s=localStorage.getItem(${key});}catch(e){}
if(s!=='ko'&&s!=='en')s=null;
var p=location.pathname.replace(/\\/+$/,'')||'/';
var pairs=${pairs},pl=null,pair=null;
for(var i=0;i<pairs.length;i++){if(pairs[i][0]===p){pl='ko';pair=pairs[i];}else if(pairs[i][1]===p){pl='en';pair=pairs[i];}}
if(pl&&s&&s!==pl){location.replace((s==='en'?pair[1]:pair[0])+location.search+location.hash);return;}
var b='';try{b=(navigator.languages&&navigator.languages[0])||navigator.language||'';}catch(e){}
document.documentElement.lang=pl||s||(String(b).toLowerCase().indexOf('en')===0?'en':'ko');
}catch(e){}})();`;
}
