import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { FeedbackStore } from '../src/feedback-store.js';

function fixture(prior = []) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE feedback (
    id TEXT PRIMARY KEY, message TEXT NOT NULL, email TEXT NOT NULL,
    site TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Inbox',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`);
  for (const row of prior) {
    db.prepare('INSERT INTO feedback (id,message,email,site,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(row.id,row.message,row.email,row.site,row.status,row.created_at,row.updated_at);
  }
  const sql = { exec(query, ...args) {
    if (/^\s*(SELECT|PRAGMA)/i.test(query)) {
      return { toArray: () => db.prepare(query).all(...args) };
    }
    db.prepare(query).run(...args);
    return { toArray: () => [] };
  } };
  const store = new FeedbackStore({ storage: { sql } },{});
  const call=async (route, body={}) => {
    const response=await store.fetch(new Request('https://feedback-store.internal/'+route,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
    }));
    return { status:response.status, data:await response.json() };
  };
  return {db, store, call};
}
const oldRows=[
  {id:'uuid-old-1',message:'Conquest bug',email:'private1@example.com',site:'conquest.shauryaswebsites.com',status:'Done',created_at:'2026-11-01',updated_at:'2026-11-03'},
  {id:'uuid-old-2',message:'Navigation',email:'private2@example.com',site:'navigation.shauryaswebsites.com',status:'Inbox',created_at:'2026-11-02',updated_at:'2026-11-04'}
];
test('existing tickets gain stable, unique four-character IDs without changing old fields',async()=>{
  const {db,call,store}=fixture(oldRows);
  const {data}=await call('list-filtered',{offset:0,limit:100,status:'all'});
  assert.equal(data.total,2);
  const codes=data.items.map(row=>row.short_id);
  assert.equal(new Set(codes).size,2);
  assert.ok(codes.every(code=>/^[a-z0-9]{4}$/.test(code)));
  for(const old of oldRows){
    const row=db.prepare('SELECT * FROM feedback WHERE id=?').get(old.id);
    for(const key of Object.keys(old)) assert.equal(row[key],old[key]);
  }
  const again=new FeedbackStore({storage:{sql:store.sql}},{});
  assert.ok(again);
  const after=(await call('list-filtered',{offset:0,limit:100,status:'all'})).data.items.map(row=>row.short_id);
  assert.deepEqual(after,codes);
});
test('new submissions return permanent references and existing board APIs include them',async()=>{
  const {call}=fixture(oldRows);
  const codes=new Set();
  for(let i=0;i<40;i++){
    const {status,data}=await call('submit',{id:'new-'+i,message:'Test '+i,email:'hidden@example.com',site:'feedback.shauryaswebsites.com',now:'2026-12-02'});
    assert.equal(status,200);
    assert.match(data.short_id,/^[a-z0-9]{4,12}$/);
    assert.equal(codes.has(data.short_id),false);
    codes.add(data.short_id);
  }
  const list=(await call('list',{admin:false})).data.items;
  assert.equal(list.length,42);
  assert.ok(list.every(row=>row.short_id && !('email' in row)));
  const admin=(await call('list',{admin:true})).data.items;
  assert.ok(admin.every(row=>'email' in row && row.short_id));
});
test('exact lookup excludes private email and rejects invalid reference',async()=>{
  const {call}=fixture(oldRows);
  const listing=(await call('list-new',{offset:0,limit:10})).data.items;
  assert.equal(listing.length,1);
  const code=listing[0].short_id;
  const found=await call('lookup',{short_id:code});
  assert.equal(found.status,200);
  assert.equal(found.data.item.id,'uuid-old-2');
  assert.ok(!('email' in found.data.item));
  assert.equal((await call('lookup',{short_id:'bad!'})).status,400);
  assert.equal((await call('lookup',{short_id:'zzzzzzzzzzzz'})).data.item,null);
});
