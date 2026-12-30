import {
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import type { Database } from "./database";
import { MongoServerError } from "mongodb";
import { mobile, billingEmail } from '../frontend/src/contacts'
import type { IncomingMessage, ServerResponse } from "node:http";
import {first} from "./rounds";
import {fullKiranaShop, initialShop} from "../frontend/src/catalog";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
export async function hashAccountPassword(
  password: string,
  salt = randomBytes(16).toString("hex"),
) {
  const hash = await derive(password, salt);
  return { salt, hash: hash.toString("hex") };
}
const lifetime = 7 * 86400;

export function accounts(db: Database, secure: boolean) {
  const cookie = secure ? "__Host-society" : "sc_local";
  const attempts = new Map<string, number>();
  let reset = Date.now() + 60000,
    working = 0;
  async function session(req: IncomingMessage) {
    const raw = req.headers.cookie
      ?.split("; ")
      .find((c) => c.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    const key = digest(raw || "");
    const record = raw
      ? await db.sessions.findOne({ _id: key, expires: { $gt: new Date() } })
      : null;
    const account = record ? await db.users.findOne({_id:record.account}) : null;
    if(account && !account.role){
      const memberships=await db.db.collection<{room:{members:{account?:string;coordinator?:boolean;merchant?:boolean;name:string}[];rehearsal?:boolean}}>('societies').find({'room.members.account':account._id,'room.rehearsal':{$ne:true}}).toArray();
      const roles=new Set(memberships.flatMap(s=>s.room.members.filter(m=>m.account===account._id).map(m=>m.coordinator?'coordinator':m.merchant?'merchant':'resident')));
      if(roles.size===1){
        const role=[...roles][0] as 'resident'|'coordinator'|'merchant';
        const name=memberships.flatMap(s=>s.room.members).find(m=>m.account===account._id)?.name || 'Member';
        await db.users.updateOne({_id:account._id,role:{$exists:false}},{$set:{role,name}});
        account.role=role;account.name=name;
      }
    }
    const user = account ? { id: account._id, role:account.role } : null;
    return { key, user };
  }
  async function auth(
    req: IncomingMessage,
    res: ServerResponse,
    action: string,
  ) {
    function send(status: number, data: unknown) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }
    const { key, user } = await session(req);
    if (action === "session") {
      if (!user) return send(200, null);
      const profile = await db.users.findOne(
        { _id: user.id },
        { projection: { email: 1, name:1, role:1, phone:1, billingEmail:1, whatsappConsent:1 } },
      );
      if (!profile) return send(200, null);
      if (!profile.role) return send(409,{error:'This older account needs a role migration before sign-in.'});
      if(profile.role==='merchant'){
        const societies=db.db.collection<{_id:string;room:import('./room-api').Room}>('societies');
        const own=await societies.findOne({'room.members':{$elemMatch:{account:user.id,flat:'STORE',merchant:true}},'room.storeOwner':{$exists:false}});
        if(own && !own.room.rehearsal){
          await societies.updateOne({_id:own._id,'room.storeOwner':{$exists:false},'room.version':own.room.version},{$set:{'room.storeOwner':user.id},$inc:{'room.version':1}});
        }
      }
      return send(200, {
        email: profile.email,
        phone: profile.phone || mobile(profile.email),
        billingEmail: profile.billingEmail || billingEmail(profile.email),
        whatsappConsent:!!profile.whatsappConsent,
        name: profile.name,
        role: profile.role,
        profiles: await db.profiles(user.id),
      });
    }
    async function rotate(id?: string) {
      const raw = id ? randomBytes(32).toString("hex") : "";
      await db.sessions.deleteOne({ _id: key });
      if (id)
        await db.sessions.insertOne({
          _id: digest(raw),
          account: id,
          expires: new Date(Date.now() + lifetime * 1000),
        });
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          raw +
          "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
          (id ? lifetime : 0) +
          (secure ? "; Secure" : ""),
      );
      send(200, { ok: true });
    }
    if (action === "logout") return rotate();
    if (!["register", "login", "contact"].includes(action))
      return send(404, { error: "Unknown action." });
    if (Date.now() >= reset) {
      attempts.clear();
      reset = Date.now() + 60000;
    }
    const ip = req.socket.remoteAddress || "";
    const count = (attempts.get(ip) || 0) + 1;
    attempts.set(ip, count);
    if (count > 30 || working >= 4)
      return send(429, { error: "Please wait a minute and try again." });
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 2048) return send(413, { error: "Request too large." });
    }
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return send(400, { error: "Invalid request." });
    }
    const email =
      typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    const phone=mobile(data?.phone)
    if(action==='contact'||action==='register'){
      if(!phone)return send(400,{error:'Enter a valid 10-digit Indian mobile number.'})
      if(!billingEmail(email))return send(400,{error:'Enter a valid email address for bills.'})
      if(action==='contact'&&!user)return send(401,{error:'Sign in again.'})
      const existing=await db.users.findOne({email:{$in:[phone,'+'+phone,phone.slice(2)]}})
      if(existing&&existing._id!==user?.id)return send(409,{error:'This number is already used for sign-in.'})
      if(action==='contact'&&user){
        try{
          await db.users.updateOne({_id:user.id},{$set:{phone,billingEmail:email,whatsappConsent:data.whatsappConsent==='on'}})
          return send(200,{ok:true})
        }catch(e){
          if(e instanceof MongoServerError&&e.code===11000)return send(409,{error:'This mobile number is already registered.'})
          throw e
        }
      }
    }
    const password = data?.password;
    if (
      !(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /^\+?[0-9]{8,15}$/.test(email)) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 15 ||
      password.length > 128
    )
      return send(400, {
        error: "Enter an email and a password of 15–128 characters.",
      });
    working++;
    try {
      const row = await db.users.findOne({ email }) ??
        (action==='login' && mobile(email) ? await db.users.findOne({phone:mobile(email)}) : null);
      const salt = row?.salt ?? randomBytes(16).toString("hex");
      const hash = await derive(password, salt);
      if (action === "register") {
        const id = randomUUID();
        const name=typeof data.name==='string'?data.name.trim():'';
        const role=data.role;
        if(!name || name.length>32 || !['resident','coordinator','merchant'].includes(role))return send(400,{error:'Enter your name and choose a role.'});
        const flat=role==='resident' ? String(data.flat||'').trim().toUpperCase() : role==='coordinator'?'COORD':'STORE';
        if(!/^[A-Z0-9][A-Z0-9-]{0,13}$/.test(flat))return send(400,{error:'Enter a valid flat number.'});
        const address=String(data.address||'').trim();
        if(role!=='resident' && (!address || address.length>120))return send(400,{error:'Enter an address.'});
        const society=String(data.society||'').trim(), store=String(data.store||'').trim();
        if(role==='coordinator' && (!society || !store) || role==='merchant' && !store)return send(400,{error:'Enter the society and store details.'});
        let code=role==='resident'?String(data.code||'').trim().toUpperCase():randomBytes(6).toString('hex').toUpperCase();
        let room=role==='resident'?await db.store.load(code):undefined;
        if(role==='resident' && (!room || room.rehearsal))return send(400,{error:'Invalid society invite code.'});
        if(room?.members.some(m=>m.flat.replaceAll('-','')===flat.replaceAll('-','')))return send(409,{error:'This flat has already joined.'});
        try {
          await db.users.insertOne({
            _id: id,
            email,
            phone,
            whatsappConsent:data.whatsappConsent==='on',
            salt,
            hash: hash.toString("hex"),
            name,role,address,
          });
        } catch (e) {
          if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
          return send(409, {
            error: "This email or phone is already registered. Try signing in.",
          });
        }
        try{
          const starter = role === 'resident' ? initialShop() : fullKiranaShop();
          const member={name,flat,token:randomUUID(),packs:starter.products.map(()=>0),account:id,coordinator:role==='coordinator',merchant:role==='merchant',approved:role!=='resident'};
          if(room){
            member.packs = room.shop.products.map(()=>0);
            room.members.push(member);
            room.version++;
          }
          else room={name:role==='merchant'?store:society,store,shop:starter,round:first(),history:[],version:1,packed:false,members:[member],messages:[],...(role==='merchant'?{storeOwner:id}:{})};
          if(!await db.store.save(code,room,role!=='resident'))throw Error('Society changed');
        }catch{await db.users.deleteOne({_id:id});return send(409,{error:'Could not join this society. Please try again.'})}
        return rotate(id);
      }
      if (!row || !timingSafeEqual(Buffer.from(row.hash, "hex"), hash))
        return send(401, { error: "Incorrect email or password." });
      return rotate(row._id);
    } finally {
      working--;
    }
  }
  return { auth, session };
}
