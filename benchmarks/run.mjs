import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { PgStore } from "../apps/api/dist/db/postgres.js";
import { evaluateExpression, publishErrors } from "@dfb/engine";
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to an isolated test database");
process.env.API_REQUESTS_PER_MINUTE = "10000";
process.env.STRICT_REQUESTS_PER_MINUTE = "10000";
const {createApp} = await import("../apps/api/dist/app.js");
const db = new PgStore(process.env.TEST_DATABASE_URL);
const vus = Number(process.env.VUS || 500);
const rule = '(age >= 18 AND country == "India") OR experience > 3';
const times = Array.from({length:10000},()=>{
  const start=performance.now();
  evaluateExpression(rule,{age:22,country:"India"});
  return performance.now()-start;
}).sort((a,b)=>a-b);
console.log("Rule parse and evaluate p95 (ms)", times[9500]);
const schema = {title:"Benchmark",questions:[
  {id:"age",key:"age",label:"Age",type:"number",required:true},
  {id:"details",key:"details",label:"Details",type:"text",visibleWhen:"age >= 18"}],
  graph:{nodes:["start","age","details","submit"].map((id,i)=>({id,label:id,
    type:i===0||i===3?id:"question",questionId:i===1||i===2?id:undefined})),
  edges:["age","details","submit"].map((target,i)=>({id:target,target,source:["start","age","details"][i]}))}};
if (publishErrors(schema).length) throw new Error("Invalid fixture");
await db.init();
const user=await db.createUser(randomUUID()+"@example.org","Load fixture","disabled");
const form=await db.createForm(user.id,schema);
await db.publishForm(form,user.id);
const server=createApp(db).listen(4198,"127.0.0.1");
try {
  await once(server,"listening");
  const child=spawn(process.env.K6_BIN || "k6",["run","--no-usage-report","--quiet","benchmarks/load.js"],{
    stdio:"inherit",env:{...process.env,FORM_ID:form.id,VUS:String(vus)}});
  const [code]=await once(child,"exit");
  const {total}=await db.listSubmissions(form.id,1,0);
  console.log("Persisted submissions",total,"expected",vus);
  if(code!==0 || total!==vus || times[9500]>=50) process.exitCode=1;
} finally {
  server.close();
  await db.deleteForm(form.id);
  await db.close();
}
