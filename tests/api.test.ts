import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../apps/api/src/app";
import { MemoryStore } from "../apps/api/src/db/memory";
import { PgStore } from "../apps/api/src/db/postgres";
import { updateQuestions } from "../apps/web/src/workflow";

const store = process.env.TEST_DATABASE_URL ? new PgStore(process.env.TEST_DATABASE_URL) : new MemoryStore();
const api = request(createApp(store));
beforeAll(() => store.init());
afterAll(async () => { if (store instanceof PgStore) await store.close(); });

async function register() {
  const email = randomUUID() + "@example.org";
  const {body} = await api.post("/api/auth/register").send({email, name:"Test",password:"fixture-password"}).expect(201);
  return {email, auth: {Authorization:"Bearer " + body.token}};
}

it("protects drafts, blocks invalid publishing and serializes retries across versions", async () => {
  const {auth} = await register();
  const viewer = await register();
  const {body:{form}} = await api.post("/api/forms").set(auth).send({title:"Test"}).expect(201);
  const path = "/api/forms/" + form.id;
  const publicPath = "/api/public/forms/" + form.id;
  const schema = updateQuestions(form.draftSchema,[{id:"n",key:"name",type:"text",label:"Name",required:true}]);
  const save = (revision:number) => api.put(path+"/draft").set(auth).send({revision,schema});
  const publish = (revision:number) => api.post(path+"/publish").set(auth).send({revision});
  await api.get(path).expect(401);
  await api.get(path).set(viewer.auth).expect(403);
  await api.post(path+"/collaborators").set(auth).send({email:viewer.email,role:"viewer"}).expect(201);
  await api.put(path+"/draft").set(viewer.auth).send({revision:1,schema}).expect(403);
  await api.put(path+"/draft").set(auth).send({revision:1,schema:{...schema,graph:{...schema.graph,edges:[]}}}).expect(200);
  await publish(2).expect(422);
  await save(2).expect(200);
  await save(2).expect(409);
  await publish(2).expect(409);
  await publish(3).expect(201);
  const {body:{versionId}} = await api.get(publicPath).expect(200);
  schema.questions[0].type = "number";
  await save(3).expect(200);
  await publish(4).expect(201);
  const visibility = await api.post(publicPath+"/simulate").send({versionId,answers:{}}).expect(200);
  expect(visibility.body.activeKeys).toEqual(["name"]);
  const key = randomUUID();
  const submit = (answers:object) => api.post(publicPath+"/submissions").set("Idempotency-Key",key).send({versionId,answers});
  await submit({}).expect(422);
  await submit({name:"   "}).expect(422);
  await api.post(publicPath+"/submissions").send({versionId,answers:{name:"Alex"}}).expect(400);
  await api.post(publicPath+"/simulate").send({versionId:"unknown",answers:{}}).expect(404);
  const replies = await Promise.all(Array.from({length:12},()=>submit({name:"Alex"})));
  expect(replies.filter(r=>r.status===201)).toHaveLength(1);
  expect(replies.filter(r=>r.status===200)).toHaveLength(11);
  expect(new Set(replies.map(r=>r.body.submission.id)).size).toBe(1);
  await submit({name:"Other"}).expect(409);
  const list = await api.get(path+"/submissions?version=1").set(auth).expect(200);
  expect(list.body.total).toBe(1);
  expect(list.body.submissions[0].versionId).toBe(versionId);
  expect((await api.get(path+"/submissions?version=2").set(auth)).body.total).toBe(0);
  await api.delete(path).set(viewer.auth).expect(403);
  await api.delete(path).set(auth).expect(204);
  await api.get(path).set(auth).expect(404);
  await api.get(publicPath).expect(404);
},15000);
