// ==UserScript==
// @name Nikke Union Raid -> Google Sheet Sync
// @namespace http://tampermonkey.net/
// @version 3.2.0
// @description 마젠타 유니온 관리기 · 한국 서버 명단 및 전투 기록 동기화
// @match https://www.blablalink.com/*
// @noframes
// @run-at document-start
// @grant unsafeWindow
// @grant GM_getValue
// @grant GM_setValue
// @grant GM_xmlhttpRequest
// @connect script.google.com
// @connect script.googleusercontent.com
// @connect sg-tools-cdn.blablalink.com
// @updateURL https://raw.githubusercontent.com/wnwlsghks93-sys/magenta-union/main/magenta.user.js
// @downloadURL https://raw.githubusercontent.com/wnwlsghks93-sys/magenta-union/main/magenta.user.js
// ==/UserScript==

(() => {
'use strict'
const webapp = 'https://script.google.com/macros/s/AKfycbx0dAhDvQ8aBzAVAK4L9dKpioo2cc956v738KUu9cPwu4Hb_B6dXh130gJ22vBoNtdHmw/exec'
const teams = ['22623','28506','34618']
const load = (name, fallback='') => GM_getValue('ure_'+name, fallback)
const save = (name, value) => GM_setValue('ure_'+name, String(value))
const fail = message => { throw new Error(message) }
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const cdn = 'https://sg-tools-cdn.blablalink.com/'
function request(url, payload) {
  return new Promise((resolve,reject)=>{
    const error = () => reject(new Error('연결 실패 · 전송 내역 확인 후 재시도'))
    GM_xmlhttpRequest({
      url, method: payload ? 'POST':'GET', timeout:60000, anonymous:true,
      data: payload ? JSON.stringify(payload):undefined,
      headers:{'Content-Type':'text/plain;charset=UTF-8'},
      onerror:error, ontimeout:error, onabort:error,
      onload(res){
        if(res.status!==200) return error()
        try{resolve(JSON.parse(res.responseText))}catch{error()}
      }
    })
  })
}
// Only the two Blablalink raid responses are eligible. Never read request headers.
const page=typeof unsafeWindow==='undefined'?globalThis:unsafeWindow
const direct=fetch.bind(globalThis)
// Blablalink numbers days from zero. The sheet receives one-based days.
const dayTwoHard=r=>Number(r?.day)===1&&Number(r?.difficulty)===2
const snapshots=new Map()
function raidURL(value){
  try{
    const u=new URL(String(value), "https://www.blablalink.com/")
    return u.origin==='https://api.blablalink.com'&&/^\/api\/game\/proxy\/Game\/GetUnionRaidData(OfGuildSeason)?$/.test(u.pathname)?u.pathname:''
  }catch{return ''}
}
function remember(path,body,reply,at){
  try{
    const args=JSON.parse(body)
    const data=reply.data
    const rows=Array.isArray(data?.participate_data)?data.participate_data.filter(dayTwoHard):[]
    const guild=String(args.guild_id)
    const sid=Number(args.season_id||data?.season_id||0)
    if(!teams.includes(guild)||Number(args.nikke_area_id??args.area_id)!==83||
      Number(reply.code||0)||!Array.isArray(rows)||!rows.length||rows.length>1000)return
    if(data.guild_id!=null&&String(data.guild_id)!==guild)return
    if(data.season_id&&Number(data.season_id)!==sid)return
    if(path.endsWith('OfGuildSeason')&&!sid)return
    if(!Number.isSafeInteger(sid)||sid<0)return
    const key=guild+'/'+sid
    const old=snapshots.get(key)
    if(!old||old.at<=at){
      const fresh=JSON.parse(JSON.stringify(rows))
      const recent=old&&at-old.at<600000&&old.first>=at-600000
      snapshots.set(key,{at,first:recent?old.first:at,rows:recent?mergeRows(fresh,old.rows):fresh})
    }
    if(snapshots.size>20)snapshots.delete(snapshots.keys().next().value)
  }catch{}
}
function observe(){
  const original=page.fetch
  page.fetch=function(input,options){
    const at=Date.now()
    const result=Reflect.apply(original,this,arguments)
    try{
      const path=raidURL(input?.url??input)
      if(path){
        const body=options?.body
        result.then(r=>r.clone().json()).then(json=>remember(path,body,json,at)).catch(()=>{})
      }
    }catch{}
    return result
  }
  const proto=page.XMLHttpRequest.prototype
  const open=proto.open,send=proto.send,paths=new WeakMap()
  proto.open=function(method,url){
    paths.set(this,raidURL(url))
    return Reflect.apply(open,this,arguments)
  }
  proto.send=function(body){
    const path=paths.get(this),at=Date.now()
    if(path)this.addEventListener('loadend',()=>{
      try{
        if(this.status===200)remember(path,body,this.responseType==='json'?this.response:JSON.parse(this.responseText),at)
      }catch{}
    },{once:true})
    return Reflect.apply(send,this,arguments)
  }
}
if(typeof unsafeWindow!=='undefined')try{observe()}catch{}
function mergeRows(primary,incoming){
  const rows=primary.slice()
  const tag=r=>JSON.stringify([r.day,r.difficulty,r.level,r.step,r.nickname,r.boss_id,r.total_damage].map(v=>String(v??'')))
    const counts=new Map()
    for(const row of rows)counts.set(tag(row),(counts.get(tag(row))||0)+1)
    const extra=[]
    for(const row of incoming){
      const k=tag(row)
      if(counts.get(k))counts.set(k,counts.get(k)-1)
      else extra.push(row)
    }
  return rows.concat(extra)
}
function combine(primary,guild,sid,start,includeUndated=true){
  let rows=primary
  const keys=[guild+'/'+sid]
  if(includeUndated)keys.push(guild+'/0')
  for(const key of keys){
    const snap=snapshots.get(key)
    if(snap&&snap.at>=start*1000&&Date.now()-snap.at<=600000)rows=mergeRows(rows,snap.rows)
  }
  return rows
}

async function api(action,params) {
  const path = action==='profile'?'ugc/proxy/standalonesite/User/GetUserInfoNew':'game/proxy/Game/'+action
  const common = {language:'ko',env:'prod',area_id:'global',source:'pc_web',game_id:'16',intl_game_id:'29080',
    data_statistics_scene:'outer',data_statistics_page_id:'https://www.blablalink.com/shiftyspad',
    data_statistics_client_type:'pc_web',data_statistics_lang:'ko'}
  const response = await direct('https://api.blablalink.com/api/'+path,{
    method:'POST', credentials:'include', signal:AbortSignal.timeout(20000),
    headers:{'Content-Type':'application/json','x-common-params':JSON.stringify(common),'x-language':'ko','x-channel-type':'2'},
    body:JSON.stringify(params)
  })
  if(!response.ok) fail('블라링크 연결 실패')
  const json=await response.json()
  if(Number(json.code)===1303028&&action==='GetUnionRaidDataOfGuildSeason')return {participate_data:[]}
  if(Number(json.code)===1303028 && action==='GetGuildMembers') return {items:[]}
  if(Number(json.code||0)) fail('블라링크 오류 '+Number(json.code))
  return json.data??json
}
function account(){
  const panel=document.body.innerText.split(/게임\s*연동/).at(-1)
  const found=panel.match(/^\s*(.+?)\s*Lv[.]?\s*\d+\s*Korea\s*UID\s*[:：]?\s*(\d+)/i)
  if(!found||!document.body.innerText.match(/게임\s*연동/)) fail('한국 서버 게임 연동 정보가 보이는 ShiftyPad를 열어 주세요.')
  return {nick:found[1].trim(), uid:found[2]}
}
async function roster(user){
  const matches=[]
  for(const guild of teams){
    const {items}=await api('GetGuildMembers',{nikke_area_id:83,guild_id:guild})
    if(items==null)continue
    if(!Array.isArray(items))fail('명단 형식 오류')
    const people=items.map(person=>{
      const id=['uid','user_id','role_id','player_id','intl_open_id'].map(k=>person[k])
        .find(v=>typeof v==='string'||Number.isSafeInteger(v))
      return {name:String(person.nickname??person.nick??person.name??'').trim(),
        sync:Number(person.synchro_level??person.sync_level)||0,id:/^\d{1,25}$/.test(id)?String(id):''}
    })
    if(!people.some(p=>p.name===user.nick)) continue
    if(people.length>32||people.some(p=>!p.name)||new Set(people.map(p=>p.name)).size!==people.length) fail('명단 중복 또는 인원 오류')
    matches.push({people,guild,operator:user.nick})
  }
  if(matches.length!==1) fail('소속 확인 실패 · 계정과 동명이인을 확인하세요.')
  return matches[0]
}
function bossFields(b){
  return {boss:(b.name_localvalues?.ko||'Unknown').split('[')[0].trim(),bossId:b.boss_id||'',iconId:b.icon_id||''}
}
function attack(a,season,map){
  if(!a.nickname||!Array.isArray(a.squad)||!Number.isSafeInteger(Number(a.total_damage))) fail('불완전한 공격 기록')
  const slots=Array.from({length:5},(_,i)=>a.squad.find(c=>Number(c.slot)===i+1))
  const levels=slots.map(c=>Number(c?.lv||c?.level)||0)
  return {...bossFields(a),season,nickname:a.nickname,openid:a.openid||'',totalDamage:Number(a.total_damage),
    isFinalHit:Boolean(a.is_final_hit),day:Number(a.day??0)+1,difficulty:Number(a.difficulty),level:a.level||0,
    step:a.step||0,element:a.element_id?.[0]||'',levels,syncLv:Math.max(...levels),squadRaw:JSON.stringify(a.squad),
    chars:slots.map(c=>c?(map[Math.trunc(c.tid/100)]||'Unknown('+c.tid+')'):''),
    breaks:slots.map(c=>{
      if(!c)return ''
      const n=c.tid%100
      return n>=1&&n<=4?(n-1)+'돌':n>=5&&n<=11?(n-4)+'코강':'?('+n+')'
    })}
}
async function tables(){
  const urls=new Set([cdn+'rm-58/a7f993363fe3e2df8a4a7e579decc872.json'])
  for(const entry of globalThis.performance?.getEntriesByType?.('resource')||[]){
    const file=entry.name.split('?')[0]
    if(file.startsWith(cdn+'rm-58/')&&/\/[a-f0-9]{32}\.json$/.test(file)&&urls.size<24)urls.add(file)
  }
  const seasons=new Map()
  for(const url of urls){
    const rows=await request(url).catch(()=>[])
    if(!Array.isArray(rows))continue
    for(const s of rows){
      if(+s?.id>1000000&&+s.id<1001000&&+s.start_ts>0&&+s.end_ts>+s.start_ts&&s.caculate_ts>=s.end_ts)
        seasons.set(Number(s.id),s)
    }
  }
  return Array.from(seasons.values())
}
function describeSeason(calendar,now){
  const rows=calendar.slice().sort((a,b)=>a.start_ts-b.start_ts)
  const s=rows.filter(r=>r.start_ts<=now).at(-1)||rows[0]
  if(!s)return ['시즌 미확인','레이드 화면을 열고 소속을 확인하세요.']
  const date=t=>new Date(t*1000).toISOString().slice(0,16).replace('T',' ').replaceAll('-','.')
  const start=date(s.start_ts),end=date(s.end_ts)
  const state=now<s.start_ts?'예정':now<=s.end_ts?'진행 중':now<=s.caculate_ts?'정산 중':'종료'
  return ['S'+(s.id-1000000)+' · '+state,start+' – '+(start.slice(0,4)===end.slice(0,4)?end.slice(5):end)+' UTC']
}
let displayCalendar=()=>{}
async function raid(guild,history,preview=0){
  const [calendar,profile,names,dictionary]=await Promise.all([
    tables(),
    api('profile',{}).catch(()=>({})),
    request(cdn+'wi-97/ni-77/ffc69c4074f27bc772acbe869127e616.json').catch(()=>[]),
    request(webapp+'?action=charmap').catch(()=>({}))
  ])
  const now=Date.now()/1000
  const started=calendar.filter(s=>s.start_ts>0&&s.start_ts<=now).sort((a,b)=>b.start_ts-a.start_ts)
  const current=started[0]
  displayCalendar(calendar)
  const id=String(profile.info?.intl_openid||'').replace(/^\d+-/,'')
  const map={...dictionary.map}
  for(const unit of names) if(unit.name_localkey?.name) map[Math.trunc(unit.id/100)]=unit.name_localkey.name
  if(!Object.keys(map).length)fail('니케 이름을 불러오지 못했어요.')
  const ceiling=history?Number(load('seasonLimit'))||0:0
  const active=current&&now<=Number(current.caculate_ts)
  const known=current?Number(current.id)-1000000:0
  const forced=Number(preview)
  const query={guild_id:guild,intl_open_id:id,nikke_area_id:83}
  const data={records:[],charMap:map,liveSeasons:[]}
  const groups=new Map()
  let last=0
  const valid=(res,n)=>{
    if(res.guild_id&&String(res.guild_id)!==guild)fail('기수 불일치')
    if(res.season_id&&Number(res.season_id)!==1000000+n)fail('시즌 불일치')
    if(res.participate_data!=null&&!Array.isArray(res.participate_data))fail('공격 목록 형식 오류')
    return res.participate_data||[]
  }
  async function archive(n){
    const answer=await api('GetUnionRaidDataOfGuildSeason',{guild_id:guild,area_id:83,season_id:String(1000000+n)}).catch(err=>{
      if(!combine([],guild,1000000+n,0,false).length)throw err
      return {}
    })
    const rows=valid(answer,n)
    if(rows.length)last=Math.max(n,last)
    const hard=rows.filter(dayTwoHard)
    const saved=combine(hard,guild,1000000+n,0,false)
    if(saved.length)groups.set(n,saved)
    status.textContent='S'+n+' 종료 시즌 · '+saved.length+'타'
    return rows.length>0
  }
  if(forced){
    if(!active||forced!==known)await archive(forced)
  }else if(history||!known){
    let empty=0
    const end=Math.min(115,ceiling||115,active?known-1:115)
    for(let n=35;n<=end;n++){
      if(account().uid!==owner)fail('계정 변경 · 수집 중단')
      empty=await archive(n)?0:empty+1
      if(empty>=12&&n>=known&&!ceiling)break
      if(n<end)await pause(400)
    }
  }else if(!active){
    await archive(known)
  }
  const latest=Math.max(known,last)
  if((!forced||forced===known)&&(!ceiling||ceiling>=latest||forced)){
    const live=id?await api('GetUnionRaidData',query).catch(()=>null):null
    const explicit=Number(live?.season_id||0)-1000000
    const n=explicit>0?explicit:latest
    if(n>=35&&Number.isInteger(n)&&(!forced||forced===n)&&(!ceiling||n<=ceiling)){
      const directRows=valid(live||{},n).filter(dayTwoHard)
      const prior=groups.get(n)||[]
      // When a season is over, an undated current feed may already belong to the next season.
      const confirmed=explicit>0||(active&&n===known)
      const start=calendar.find(s=>Number(s.id)===1000000+n)?.start_ts||0
      const combined=combine(confirmed?directRows:[],guild,1000000+n,start,active&&known===n)
      const joined=mergeRows(combined,prior)
      pageCount=combined.length-(confirmed?directRows.length:0)
      if(!confirmed&&directRows.length)status.textContent='시즌 번호 없는 최신 응답은 제외 · 종료 기록 기준'
      if(joined.length)groups.set(n,joined)
      status.textContent='S'+n+' 직접 '+(confirmed?directRows.length:0)+' · 화면 보충 '+pageCount+' · 합계 '+joined.length+'타'
      if(confirmed&&directRows.length&&active&&known===n){
        data.liveSeasons.push(n)
        const hp=await api('GetUnionRaidLevelInfo',query).catch(()=>null)
        const entries=hp?.level_info?.filter(stage=>Number(stage.difficulty)===2).flatMap(stage=>(stage.boss_info||[]).map(b=>({
          ...bossFields(b),difficulty:stage.difficulty,level:stage.level,elementId:b.element_id?.[0]||'',
          maxHp:Number(b.max_hp)||0,currentHp:Number(b.current_hp)||0
        })))
        if(entries?.length)data.bossLevels={entries,season:n}
      }
      if(!live&&!joined.length&&!history)fail('현재 시즌 조회 실패 · 레이드 화면에서 다시 시도하세요.')
    }
  }
  for(const [n,rows] of groups)for(const row of rows)data.records.push(attack(row,n,map))
  if(!data.records.length)return null
  return data
}

let status,lines,setAuto,pageCount=0
let busy=false, owner='', timer, automatic=false
async function collect(mode){
  if(busy){status.textContent='이미 실행 중입니다.';return}
  busy=true
  pageCount=0
  status.textContent=({check:'소속 확인',list:'명단 동기화',preview:'시즌 검증',current:'현재 시즌',range:'시즌 범위'})[mode]+' 시작'
  try{
    const me=account()
    if(owner && owner!==me.uid)fail('계정 변경 감지 · 새로고침하세요.')
    owner=me.uid
    const group=await roster(me)
    const t=teams.indexOf(group.guild)+1
    if(account().uid!==owner) fail('계정 변경 · 전송 중단')
    status.textContent=me.nick+' · '+t+'기 · '+group.people.length+'명'
    if(mode==='check'){displayCalendar();return}
    if(mode==='preview'){
      const n=Number(load('seasonLimit'))||0
      const result=await raid(group.guild,false,n)
      if(account().uid!==owner)fail('계정 변경 · 검증 중단')
      const all=result?.records||[]
      const target=n||Math.max(0,...all.map(r=>r.season))
      const selected=all.filter(r=>r.season===target)
      const sum=selected.reduce((a,r)=>a+r.totalDamage,0)
      status.textContent=(target?'S'+target:'최신')+' 검증 · '+new Set(selected.map(r=>r.nickname)).size+'명 '+selected.length+'타 · '+sum.toLocaleString('ko-KR')+' · 전송 없음'
      return
    }
    const secret=load('mg'+group.guild)
    if(!/^[0-9a-f]{64}$/.test(secret))fail(t+'기 키를 먼저 저장하세요.')
    const body=mode==='list'?{records:[]}:await raid(group.guild,mode==='range')
    if(!body){status.textContent='Day 2 HARD 0건 · 전송 생략';return}
    const final=account()
    if(final.uid!==owner||final.nick!==group.operator)fail('계정 변경 · 전송 중단')
    status.textContent=t+'기 전송 중…'
    const result=await request(webapp,{...body,magenta:group,secret})
    const r=result.roster
    if(!result.ok||!r?.ok||Number(r.count)!==group.people.length)fail('반영 확인 실패 · 기수별 키와 시트 이력을 확인하세요.')
    const stamp=r.count+'명 · '+r.at
    save('status'+t,stamp)
    lines[t].textContent=t+'기 '+stamp
    status.textContent=t+'기 명단 반영 '+r.count+'명 · 추가 '+r.join+' · 누락 '+r.missing+' · 닉변 '+r.rename+
      (mode==='list'?'':'\n공격 전송 '+body.records.length+'건 · 화면 보충 '+pageCount+'건 · 신규 '+(result.added||0)+' · 교체 '+(result.replaced||0)+' · 중복 '+(result.skipped||0))
  }catch(e){
    status.textContent=e.name==='Error'?e.message:'조회 실패 · 로그인과 네트워크를 확인하세요.'
    if(automatic)setAuto(false)
  }finally{busy=false}
}

function mount(){
const host=document.createElement('aside')
const panel=host.attachShadow({mode:'closed'})
document.body.append(host)
function add(parent,tag,text=''){
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
function button(parent,label,action){
  const node=add(parent,'button',label)
  node.type='button'
  node.onclick=e=>{if(e.isTrusted)action()}
  return node
}
add(panel,'style',`
:host{all:initial!important;position:fixed!important;right:12px!important;bottom:12px!important;z-index:2147483646!important;display:block!important;width:min(316px,calc(100vw - 24px))!important}
*{box-sizing:border-box}
article{font:13px/1.45 "Malgun Gothic",system-ui,sans-serif;color:#eff4ff;background:#141e30;border:1px solid #384963;border-radius:14px;padding:14px;max-height:calc(100vh - 24px);overflow:auto;box-shadow:0 10px 36px #02071759;scrollbar-width:thin;color-scheme:dark}
header,footer,small{display:flex;align-items:center;justify-content:space-between;gap:6px}
header{font-size:14px;font-weight:700}
header span{color:#a9c5ff;font:600 11px system-ui;margin-right:auto}
div{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:7px}
button,input{font:inherit;font-size:12px;min-width:0;width:100%;height:33px;border-radius:7px;border:1px solid transparent;padding:0 6px;color:#f4f7ff}
button,summary{cursor:pointer}
button{background:#344563;font-weight:bold}
button:hover{filter:brightness(1.18)}
button:active{transform:translateY(1px)}
button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid #90c5ff;outline-offset:1px}
header button{width:28px;height:26px;font:18px/1 system-ui}
.primary{background:#3068e7}
.toggle{background:#634247}
.active{background:#18685e}
.season{background:#0c1628;padding:9px 10px;border-radius:8px;gap:4px;grid-template-columns:1fr auto;align-items:center}
.season strong{font-size:11px;color:#ffb6a6}
time{grid-column:1/-1;font:11px/1.5 system-ui;color:#bfcee4}
output{display:block;margin:9px 0 9px;color:#ffda79;font-weight:bold;overflow-wrap:anywhere}
small{font-size:12px;color:#ced9ec;margin-top:5px;font-variant-numeric:tabular-nums}
small span{color:#a8bad6;font-size:11px}
section>small:first-of-type{margin-top:12px}
details{margin:10px 0;padding:9px 0;border-block:1px solid #304059}
summary{color:#c7d5ec;font-size:12px}
details div{grid-template-columns:1fr 88px}
label,aside{color:#adbfda;font-size:11px}
input{display:block;background:#0b1424;border-color:#384a65;margin-top:4px;padding:0 9px}
details input{margin:0}
footer{font-weight:bold;margin:12px 0 6px;font-size:12px}
footer span{font-size:11px;color:#ffcf73}
pre{height:112px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#08111f;border:1px solid #2b3e5d;border-radius:8px;margin:0;padding:8px;font:11px/1.65 "Malgun Gothic",system-ui;color:#dce8ff;scrollbar-width:thin}
aside{display:block;margin-top:8px}
`)
const card=add(panel,'article')
const head=add(card,'header','마젠타 유니온 관리기')
add(head,'span','v3.2.0')
const box=add(card,'section')
const fold=button(head,'−',()=>{
  box.hidden=!box.hidden
  fold.textContent=box.hidden?'+':'−'
  fold.title=box.hidden?'열기':'접기'
})
fold.title='접기'
const seasonBar=add(box,'div')
seasonBar.className='season'
const seasonName=add(seasonBar,'b','시즌 확인 중…')
add(seasonBar,'strong','Day 2 HARD')
const period=add(seasonBar,'time')
let sequence=0
displayCalendar=async calendar=>{
  const token=++sequence
  const info=describeSeason(calendar||await tables().catch(()=>[]),Date.now()/1000)
  if(token===sequence)[seasonName.textContent,period.textContent]=info
}
if(typeof GM_xmlhttpRequest==='function')displayCalendar()
const identityLine=add(box,'output','소속을 확인해 주세요.')
let logBox
const historyLines=[]
function writeLog(message){
  const time=new Date().toTimeString().slice(0,8)
  const safe=String(message).replace(/[a-f0-9]{32,}/gi,'[숨김]')
  historyLines.push(time+'  '+safe)
  if(historyLines.length>80)historyLines.shift()
  if(logBox){
    logBox.textContent=historyLines.join('\n')
    logBox.scrollTop=logBox.scrollHeight
  }
}
status={set textContent(message){
  if(/^.+ · [123]기 · \d+명$/.test(message))identityLine.textContent=message
  if(message.startsWith('계정 변경')||message.startsWith('소속 확인 실패')||message.startsWith('한국 서버'))identityLine.textContent='소속을 다시 확인해 주세요.'
  writeLog(message)
}}
const row=add(box,'div')
button(row,'소속 확인',()=>collect('check'))
button(row,'명단 동기화',()=>collect('list')).className='primary'
lines={}
for(let i=1;i<=3;i++){
  const line=add(box,'small')
  const count=add(line,'b'),date=add(line,'span')
  lines[i]={set textContent(text){
    const [n,at]=text.split(' · ')
    count.textContent=n
    date.textContent=at||''
  }}
  lines[i].textContent=i+'기 '+load('status'+i,'동기화 전')
}
const settings=add(box,'details')
add(settings,'summary','기수별 키 설정')
teams.forEach((guild,index)=>{
  const key='mg'+guild
  const line=add(settings,'div')
  const field=add(line,'input')
  field.type='password'
  field.autocomplete='off'
  field.placeholder=load(key)?'저장됨':guild+' 동기화 키'
  button(line,(index+1)+'기 키 저장',()=>{
    const value=field.value.trim()
    field.value=''
    if(!/^[a-f0-9]{64}$/.test(value)){status.textContent='키 형식을 확인하세요.';return}
    save(key,value)
    field.placeholder='저장됨'
    status.textContent=(index+1)+'기 키 저장 완료'
  })
})
const fields=add(box,'div')
function numberInput(title,key,min,max,initial){
  const label=add(fields,'label',title)
  const input=add(label,'input')
  input.type='number'
  input.min=min
  input.max=max
  input.value=load(key,initial)||initial
  input.placeholder='자동 탐색'

  return input
}
const minutes=numberInput('자동 간격(분) ','intervalMin',1,1440,5)
const limit=numberInput('마지막 시즌 ','seasonLimit',35,999,'')
if(limit.value==='0')limit.value=''
const actions=add(box,'div')
button(actions,'설정 저장',()=>{
  if(!minutes.value||!minutes.checkValidity()||!limit.checkValidity()){status.textContent='간격 1~1440분, 시즌 35 이상 또는 빈칸';return}
  save('intervalMin',minutes.value)
  save('seasonLimit',limit.value||0)
  if(automatic)setAuto(true)
  refreshBadge()
  status.textContent='설정 저장 완료'
})
actions.firstChild.className='primary'
const toggle=button(actions,'자동갱신 켜기',()=>setAuto(!automatic))
const manual=add(box,'div')
button(manual,'현재 시즌 1회',()=>collect('current'))
button(manual,'시즌 범위 1회',()=>collect('range'))
const verify=button(box,'시즌 검증 · 전송 없음',()=>collect('preview'))
verify.style.marginTop='7px'
verify.title='저장한 마지막 시즌만 조회합니다. 빈칸은 최신 시즌입니다.'
const logTitle=add(box,'footer','실행 로그')
const badge=add(logTitle,'span')
function refreshBadge(){
  badge.textContent='자동갱신 '+(automatic?'ON':'OFF')+' · '+(load('intervalMin')||5)+'분'
  toggle.className=automatic?'active':'toggle'
}
setAuto=function(enable){
  clearInterval(timer)
  automatic=enable
  save('magentaAuto',enable?1:0)
  toggle.textContent=enable?'자동갱신 끄기':'자동갱신 켜기'
  refreshBadge()
  writeLog(badge.textContent)
  if(enable)timer=setInterval(()=>collect('current'),60000*Math.max(1,Number(load('intervalMin'))||5))
}
logBox=add(box,'pre')
refreshBadge()
writeLog('관리기 준비 완료')
add(box,'aside','명단과 전투 기록은 마젠타 운영 시트로 전송됩니다. 계정 전환 전 자동갱신을 끄세요.')
if(load('magentaAuto')==='1'&&location.pathname.startsWith('/shiftyspad'))setAuto(true)
}
if(document.body)mount()
else document.addEventListener('DOMContentLoaded',mount,{once:true})
})()

