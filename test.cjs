const fs=require('fs'),assert=require('assert/strict')
const src=fs.readFileSync('magenta.user.js','utf8')
const perTeam=['22623','28506','34618']
async function test(team){
 const storage={},posts=[],status={},doc={body:{innerText:'게임 연동\nTest\nLv.123\nKorea UID: 12345678'}}
 const guild=perTeam[team-1]
 const row={nickname:'Test',squad:[{tid:101,slot:3,lv:400}],total_damage:50000000000,day:1,difficulty:2,is_final_hit:true}
 const ignored=[{...row,day:0},{...row,difficulty:1},{...row,day:2}]
 let replay=false
 const hits=process.env.TEST_HITS?JSON.parse(process.env.TEST_HITS):Array.from({length:91},(_,i)=>i+1)
 const fixture=hits.map((d,i)=>({...row,nickname:'P'+Math.floor(i/3),total_damage:d}))
 let empty=false,duplicate=false,expired=false
 const api=async(url,request)=>{
  const action=url.split('/').pop(),p=JSON.parse(request.body)
  if(replay&&action==='GetUnionRaidDataOfGuildSeason'){
    const season=Number(p.season_id)-1000000
    return {ok:true,json:async()=>({code:0,data:{season_id:p.season_id,participate_data:season===47?[...ignored,...fixture]:[]}})}
  }
  const data={
   GetGuildMembers:{items:duplicate||p.guild_id===guild?[{nickname:'Test'}]:[]},
   GetUserInfoNew:{info:{intl_openid:'16-123'}},
   GetUnionRaidData:{participate_data:empty?ignored:[...ignored,row]},
   GetUnionRaidLevelInfo:{level_info:[1,2].map(difficulty=>({difficulty,boss_info:[{}]}))},
   GetUnionRaidDataOfGuildSeason:{participate_data:empty?ignored:[...ignored,row]}
  }[action]
  return {ok:true,json:async()=>({code:0,data})}
 }
 function send(q){
  let x=q.url.includes('rm-58')?[{id:replay?1000047:1000036,start_ts:1,end_ts:expired?2:4000000000,caculate_ts:expired?3:4000000001}]:q.url.includes('wi-97')?[{id:101,name_localkey:{name:'Unit'}}]:{}
  if(q.method==='POST'){
   posts.push(JSON.parse(q.data));x={ok:true,roster:{ok:true,count:1,at:'now'}}
  }
  q.onload({status:200,responseText:JSON.stringify(x)})
 }
 const run=new Function('document','GM_getValue','GM_setValue','GM_xmlhttpRequest','fetch','out','info',src.slice(src.indexOf("'use strict'"),src.indexOf('function mount()'))+';status=arguments[5];lines=arguments[6];return Object.assign(collect,{remember,combine,raidURL,describeSeason})')(doc,(k,v)=>storage[k]??v,(k,v)=>storage[k]=v,send,api,status,{[team]:{}})
 await run('check');assert.match(status.textContent,new RegExp(team+'기'))
 await run('list');assert.equal(posts.length,0)
 storage['ure_mg'+guild]='a'.repeat(64)
 await run('list');assert.equal(posts[0].magenta.guild,guild);assert.equal(posts[0].records.length,0)
 await run('current');assert.equal(posts[1].records[0].chars[2],'Unit');assert.equal(posts[1].records[0].totalDamage,5e10)
 await run('range');assert.deepEqual(posts[2].records.map(r=>r.season),[35,36])
 assert.deepEqual(posts[1].bossLevels.entries.map(x=>x.difficulty),[2])
 assert.ok(posts.slice(1).every(p=>p.records.every(r=>r.day===2&&r.difficulty===2)))
 empty=true;await run('current');assert.equal(posts.length,3);assert.match(status.textContent,/전송 생략/);empty=false
 assert.deepEqual(run.describeSeason([{id:1000047,start_ts:1796328000,end_ts:1796846399,caculate_ts:1797105599}],1797200000),['S47 · 종료','2026.12.03 20:00 – 12.09 19:59 UTC'])
 const path=run.raidURL('https://api.blablalink.com/api/game/proxy/Game/GetUnionRaidData')
 assert.ok(path)
 const observed=(g,s,time,records)=>run.remember(path,JSON.stringify({guild_id:g,season_id:s,nikke_area_id:83}),{data:{participate_data:records}},time)
 observed('00000',0,Date.now(),[row])
 observed(guild,1000035,Date.now(),[row,row])
 observed(guild,0,Date.now()-700000,[row,row])
 assert.equal(run.combine([row],guild,1000036,1).length,1)
 observed(guild,0,Date.now(),[...ignored,row,{...row,total_damage:11}])
 await run('current');assert.equal(posts.pop().records.length,2)
 assert.equal(run.combine([row,row],guild,1000036,1).length,3)
 expired=true;await run('current');assert.deepEqual(posts.pop().records.map(r=>r.season),[36]);storage.ure_seasonLimit='47';await run('preview');assert.match(status.textContent,/S47 검증 · 1명 1타/);assert.equal(posts.length,3)
 replay=true
 await run('preview')
 assert.match(status.textContent,/S47 검증 · 31명 91타/)
 assert.equal(posts.length,3)
 if(team===1)console.log(status.textContent)
 await run('current')
 const latest=posts.pop()
 assert.deepEqual(latest.records.map(r=>r.totalDamage),hits)
 assert.ok(latest.records.every(r=>r.season===47&&r.day===2&&r.difficulty===2))
 await run('range')
 const range=posts.pop().records
 assert.equal(range.filter(r=>r.season===35).length,2)
 assert.deepEqual(range.filter(r=>r.season===47),latest.records)
 duplicate=true;await run('list');assert.equal(posts.length,3)
 doc.body.innerText=doc.body.innerText.replace('12345678','88888888');await run('list');assert.equal(posts.length,3)
 console.log(team,'OK')
}
Promise.all([1,2,3].map(test))
const nodes=[]
function element(tag){
 const el={tag,append(child){this.firstChild??=child},attachShadow(){return element('root')},style:{},checkValidity(){return true}}
 nodes.push(el)
 return el
}
const settings={ure_mg22623:'a'.repeat(64),ure_intervalMin:'10'}
new Function('document','GM_getValue','GM_setValue',src)({body:element('body'),createElement:element},(k,v)=>settings[k]??v,(k,v)=>settings[k]=v)
assert.equal(nodes.find(n=>n.tag==='input').placeholder,'저장됨')
assert.equal(nodes.filter(n=>n.tag==='input')[3].value,'10')
assert.equal(nodes.filter(n=>n.tag==='button').length,11)
const click=name=>nodes.find(n=>n.tag==='button'&&n.textContent===name).onclick({isTrusted:true})
click('설정 저장')
click('자동갱신 켜기')
click('자동갱신 끄기')
const log=nodes.find(n=>n.tag==='pre')
assert.match(log.textContent,/설정 저장 완료/)
assert.match(log.textContent,/ON · 10분/)
assert.match(log.textContent,/OFF · 10분/)
assert.ok(!log.textContent.includes(settings.ure_mg22623))
console.log('Panel + log OK')
async function transport(){
 const page={fetch:async()=>({clone:()=>({json:async()=>({data:{participate_data:[{nickname:'mock',day:1,difficulty:2}]}})})}),XMLHttpRequest:class{
 open(){} addEventListener(k,fn){this.done=fn} send(){this.status=200;this.responseType='json';this.response={data:{participate_data:[{nickname:'xhr',day:1,difficulty:2}]}};this.done()}
 }}
 const combine=new Function('unsafeWindow',src.slice(src.indexOf("'use strict'"),src.indexOf('async function api'))+';return combine')(page)
 const url='https://api.blablalink.com/api/game/proxy/Game/GetUnionRaidData'
 const body=JSON.stringify({guild_id:'22623',nikke_area_id:83})
 await page.fetch(url,{body});await new Promise(resolve=>setImmediate(resolve))
 assert.equal(combine([],'22623',1000036,1)[0].nickname,'mock')
 const xhr=new page.XMLHttpRequest()
 xhr.open('POST',url);xhr.send(body)
 assert.equal(combine([],'22623',1000036,1)[0].nickname,'xhr')
 assert.equal(combine([],'28506',1000036,1).length,0)
 console.log('fetch + XHR OK')
}
transport()
