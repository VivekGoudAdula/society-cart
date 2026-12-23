import assert from 'node:assert/strict'
import {test} from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {testMongo} from './test-mongo.mjs'
import {transfer} from './import-sqlite.mjs'
import {connect} from './database'

test('MongoDB migration, unique emails, version checks and session expiry',async t=>{
  const mongo=await testMongo()
  const db=await connect(mongo.getUri(),'migration_test')
  const dir=mkdtempSync(join(tmpdir(),'society-migration-'))
  t.after(async()=>{await db.client.close();await mongo.stop();rmSync(dir,{recursive:true,force:true})})
  const file=join(dir,'accounts.sqlite')
  const old=new DatabaseSync(file)
  old.exec('CREATE TABLE users(id,email,salt,hash);CREATE TABLE rooms(code,data);CREATE TABLE sandbox_orders(ref,data)')
  const hash=Buffer.alloc(64,11)
  old.prepare('INSERT INTO users VALUES(?,?,?,?)').run('u','test@example.test','salt',hash)
  old.prepare('INSERT INTO rooms VALUES(?,?)').run('AB',JSON.stringify({name:'Grove',members:[{account:'u',token:'profile',flat:'A1'}],version:3}))
  old.prepare('INSERT INTO sandbox_orders VALUES(?,?)').run(JSON.stringify(['AB',1,'A1']),JSON.stringify({amount:470,id:'payment'}))
  old.close()
  assert.deepEqual(await transfer(file,undefined,false),{accounts:1,societies:1})
  assert.equal(await db.users.countDocuments(),0)
  await transfer(file,db.db,true)
  await assert.rejects(transfer(file,db.db,true),/contains data/)
  assert.equal((await db.users.findOne({_id:'u'}))?.hash,hash.toString('hex'))
  await assert.rejects(db.users.insertOne({_id:'v',email:'test@example.test',salt:'x',hash:'x'}),{code:11000})
  assert.deepEqual(await db.profiles('u'),[{code:'AB',token:'profile',label:'Grove · A1'}])
  assert.deepEqual(await db.profiles('other'),[])
  const room=await db.store.load('AB')
  assert.equal(room?.tickets?.['1-A1'].id,'payment')
  assert.ok(room)
  const results=await Promise.all(['A','B'].map(name=>db.store.save('AB',{...room,version:4,name})))
  assert.equal(results.filter(Boolean).length,1)
  assert.equal((await db.store.load('AB'))?.version,4)
  assert.equal(await db.store.save('AB',room,true),false)
  assert.equal((await db.sessions.indexes()).find(i=>i.key.expires)?.expireAfterSeconds,0)
  assert.equal(await db.sessions.countDocuments(),0)
})
