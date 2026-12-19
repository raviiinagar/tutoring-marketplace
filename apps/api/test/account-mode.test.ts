import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {join,resolve} from 'node:path';
import request from 'supertest';
import type {INestApplication} from '@nestjs/common';
import {createApplication} from '../src/app.js';
import {loadConfig,type Config} from '../src/config.js';
import {Database,migrate} from '../src/database.js';
import {decrypt} from '../src/security.js';
// @ts-expect-error Existing isolated PostgreSQL helper.
import {startDatabase} from '../../../scripts/postgres.mjs';
let app:INestApplication,db:Database,config:Config,cluster:Awaited<ReturnType<typeof startDatabase>>;
const origin='http://localhost:3000',password='Fictional-account-mode-password-321!';
const server=()=>request(app.getHttpServer());
before(async()=>{
 const socket=createServer();await new Promise<void>(r=>socket.listen(0,'127.0.0.1',r));const port=(socket.address() as {port:number}).port;await new Promise<void>(r=>socket.close(()=>r()));
 const dir=resolve('.local/tests',randomUUID());config=loadConfig({NODE_ENV:'test',DATABASE_URL:`postgres://test_user:${randomBytes(24).toString('hex')}@127.0.0.1:${port}/account_mode_test`,AUTH_SECRET:randomBytes(48).toString('hex'),WEB_ORIGIN:origin,MAIL_TRANSPORT:'capture',DEV_MAIL_DIR:join(dir,'mail'),EVIDENCE_SCANNER:'test'});
 cluster=await startDatabase(config.databaseUrl,join(dir,'postgres'));db=new Database(config.databaseUrl);
 await migrate(db);app=await createApplication(config,db,()=>new Date());
});
after(async()=>{await app?.close();await db?.close();await cluster?.stop();});
async function account(extra:Record<string,unknown>={}){
 const email=randomUUID()+'@example.test';
 await server().post('/v1/auth/registrations').set('Origin',origin).send({display_name:'Fictional adult',email,password,...extra}).expect(202);
 const mail=(await db.pool.query('SELECT encrypted_payload FROM mail_outbox WHERE user_id=(SELECT id FROM users WHERE email=$1)',[email])).rows[0];
 const token=new URL(decrypt<{verification_url:string}>(mail.encrypted_payload,config.authSecret).verification_url).hash.slice(7);
 await server().post('/v1/auth/verifications').set('Origin',origin).send({token}).expect(200);
 const login=await server().post('/v1/auth/sessions').set('Origin',origin).send({email,password}).expect(200);
 return {user:login.body.user,cookie:(login.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!};
}

test('the session check answers a visitor with 200 and no account, and a signed-in account with its mode',async()=>{
 const visitor=await server().get('/v1/auth/session').expect(200);
 assert.deepEqual(visitor.body,{user:null});
 // A malformed or unknown session is a visitor too, never an error.
 assert.deepEqual((await server().get('/v1/auth/session').set('Cookie','tm_session=not-a-session').expect(200)).body,{user:null});
 const a=await account();
 assert.equal(a.user.active_mode,'student');
 const signedIn=await server().get('/v1/auth/session').set('Cookie',a.cookie).expect(200);
 assert.equal(signedIn.body.user.id,a.user.id);
 assert.equal(signedIn.body.user.active_mode,'student');
 // /v1/me keeps its contract: a visitor is still 401.
 assert.equal((await server().get('/v1/me').expect(401)).body.code,'UNAUTHENTICATED');
});

test('PATCH /v1/me/mode remembers Student or Teacher without changing any role',async()=>{
 const a=await account();
 const before=(await server().get('/v1/me').set('Cookie',a.cookie).expect(200)).body.user;
 const saved=await server().patch('/v1/me/mode').set('Origin',origin).set('Cookie',a.cookie).send({mode:'teacher'}).expect(200);
 assert.equal(saved.body.user.active_mode,'teacher');
 const me=(await server().get('/v1/me').set('Cookie',a.cookie).expect(200)).body.user;
 assert.equal(me.active_mode,'teacher');
 assert.deepEqual(me.roles,before.roles,'a mode is a display preference: it grants no role');
 // Choosing the same mode again is accepted and changes nothing.
 await server().patch('/v1/me/mode').set('Origin',origin).set('Cookie',a.cookie).send({mode:'teacher'}).expect(200);
 const back=await server().patch('/v1/me/mode').set('Origin',origin).set('Cookie',a.cookie).send({mode:'student'}).expect(200);
 assert.equal(back.body.user.active_mode,'student');
});

test('PATCH /v1/me/mode validates its input and requires a signed-in, same-origin request',async()=>{
 const a=await account();
 for(const body of [{mode:'admin'},{mode:'teacher',extra:true},{},{mode:null}]){
  const bad=await server().patch('/v1/me/mode').set('Origin',origin).set('Cookie',a.cookie).send(body).expect(400);
  assert.equal(typeof bad.body.code,'string');assert.equal(typeof bad.body.message,'string');assert.equal(typeof bad.body.correlation_id,'string');
 }
 const anonymous=await server().patch('/v1/me/mode').set('Origin',origin).send({mode:'teacher'}).expect(401);
 assert.equal(anonymous.body.code,'UNAUTHENTICATED');assert.equal(typeof anonymous.body.correlation_id,'string');
 assert.equal((await server().patch('/v1/me/mode').set('Origin','https://elsewhere.example').set('Cookie',a.cookie).send({mode:'teacher'}).expect(403)).body.code,'ORIGIN_NOT_ALLOWED');
 assert.equal((await server().get('/v1/me').set('Cookie',a.cookie).expect(200)).body.user.active_mode,'student');
});

test('a "Become a Tutor" sign-up starts in Teacher mode; other sign-ups start as a Student',async()=>{
 assert.equal((await account({intent:'teach'})).user.active_mode,'teacher');
 assert.equal((await account({intent:'learn'})).user.active_mode,'student');
 const invalid=await server().post('/v1/auth/registrations').set('Origin',origin).send({display_name:'Fictional adult',email:randomUUID()+'@example.test',password,intent:'staff'}).expect(400);
 assert.equal(typeof invalid.body.correlation_id,'string');
});

test('choosing Learn or Teach opens that side; with both roles the saved mode stays',async()=>{
 const a=await account();
 const roles=async(value:string[])=>(await server().post('/v1/me/roles').set('Origin',origin).set('Cookie',a.cookie).send({roles:value}).expect(200)).body.user;
 assert.equal((await roles(['TUTOR'])).active_mode,'teacher');
 assert.equal((await roles(['LEARNER','TUTOR'])).active_mode,'teacher');
 assert.equal((await roles(['LEARNER'])).active_mode,'student');
 assert.equal((await server().get('/v1/me').set('Cookie',a.cookie).expect(200)).body.user.active_mode,'student');
});
