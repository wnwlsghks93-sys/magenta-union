const fs=require('fs'),assert=require('assert/strict')
const src=fs.readFileSync('magenta.user.js','utf8')
const perTeam=['22623','28506','34618']
async function test(team){
 const storage={},posts=[],status={},doc={body:{innerText:'게임 연동\nTest\nLv.123\nKorea UID: 12345678'}}
 const guild=perTeam[team-1]
 const row={nickname:'Test',squad:[{tid:101,slot:3,lv:400}],total_damage:50000000000,day:1,is_final_hit:true}
 let duplicate=false,expired=false
 const api=async(url,request)=>{
  const action=url.split('/').pop(),p=JSON.parse(request.body)
  const data={
   GetGuildMembers:{items:duplicate||p.guild_id===guild?[{nickname:'Test'}]:[]},
   GetUserInfoNew:{info:{intl_openid:'16-123'}},
   GetUnionRaidData:{participate_data:[row]},
   GetUnionRaidLevelInfo:{level_info:[]},
   GetUnionRaidDataOfGuildSeason:{participate_data:[row]}
  }[action]
  return {ok:true,json:async()=>({code:0,data})}
 }
 function send(q){
  let x=q.url.includes('rm-58')?[{id:1000036,start_ts:1,end_ts:expired?2:4000000000,caculate_ts:expired?3:4000000001}]:q.url.includes('wi-97')?[{id:101,name_localkey:{name:'Unit'}}]:{}
  if(q.method==='POST'){
   posts.push(JSON.parse(q.data));x={ok:true,roster:{ok:true,count:1,at:'now'}}
  }
  q.onload({status:200,responseText:JSON.stringify(x)})
 }
 const run=new Function('document','GM_getValue','GM_setValue','GM_xmlhttpRequest','fetch','status','lines',src.slice(src.indexOf("'use strict'"),src.indexOf('const host='))+';return collect')(doc,(k,v)=>storage[k]??v,(k,v)=>storage[k]=v,send,api,status,{[team]:{}})
 await run('check');assert.match(status.textContent,new RegExp(team+'기'))
 await run('list');assert.equal(posts.length,0)
 storage['ure_mg'+guild]='a'.repeat(64)
 await run('list');assert.equal(posts[0].magenta.guild,guild);assert.equal(posts[0].records.length,0)
 await run('current');assert.equal(posts[1].records[0].chars[2],'Unit');assert.equal(posts[1].records[0].totalDamage,5e10)
 await run('range');assert.deepEqual(posts[2].records.map(r=>r.season),[35,36])
 expired=true;await run('current');assert.equal(posts.length,3);assert.match(status.textContent,/시즌 미확인/)
 duplicate=true;await run('list');assert.equal(posts.length,3)
 doc.body.innerText=doc.body.innerText.replace('12345678','88888888');await run('list');assert.equal(posts.length,3)
 console.log(team,'OK')
}
Promise.all([1,2,3].map(test))
const nodes=[]
function element(tag){
 const el={tag,append(){},attachShadow(){return element('root')},style:{},checkValidity(){return true}}
 nodes.push(el)
 return el
}
const settings={ure_mg22623:'a'.repeat(64),ure_intervalMin:'10'}
new Function('document','GM_getValue','GM_setValue',src)({body:element('body'),createElement:element},(k,v)=>settings[k]??v,(k,v)=>settings[k]=v)
assert.equal(nodes.find(n=>n.tag==='input').placeholder,'저장됨')
assert.equal(nodes.filter(n=>n.tag==='input')[3].value,'10')
assert.equal(nodes.filter(n=>n.tag==='button').length,10)
console.log('Panel OK')
