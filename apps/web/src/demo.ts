// Browser-only portfolio build. This module is excluded from the full-stack app.
import { ApiError, type Form, type Answers } from "./api";
import { sampleJobApplication } from "../../api/src/seed/sample";
import { computeAnalytics } from "../../api/src/services/analytics";
import type { Submission, FormEvent } from "../../api/src/db/store";
import {
  evaluateActiveQuestions, validateGraph, evaluate, parseExpression, typeCheck,
  publishErrors, validateAnswers, createSnapshot, diffVersions, restoreAsDraft, type FormVersion,
} from "@dfb/engine";

type Entry = {
  form: Form;
  versions: FormVersion[];
  responses: (Submission & {key: string})[];
  events: FormEvent[];
};
const storage = "formforge.demo.v1";
const now = () => new Date().toISOString();
function create(id:string,schema:Form["draftSchema"]): Entry {
  const form:Form = {id,ownerId:"demo",title:schema.title,draftSchema:schema,revision:1,
    createdAt:now(),updatedAt:now(),status:"draft",currentVersionId:null};
  return {form,versions:[],responses:[],events:[]};
}
function publish(entry:Entry) {
  const {form,versions} = entry;
  const version = createSnapshot(form.id,versions.length+1,form.draftSchema,"demo");
  versions.push(version);
  form.status="published";
  form.currentVersionId=version.id;
  return version;
}
function read(): Entry[] {
  const saved = localStorage.getItem(storage);
  if (saved) return JSON.parse(saved);
  const sample = create("sample",sampleJobApplication);
  publish(sample);
  localStorage.setItem(storage,JSON.stringify([sample]));
  return [sample];
}

export function demoRequest(path:string,init:RequestInit) {
  const url = new URL(path,location.origin);
  const body = JSON.parse(String(init.body || "{}"));
  const method = init.method ?? "GET";
  const entries = read();
  const persist = () => localStorage.setItem(storage,JSON.stringify(entries));
  const answers:Answers = body.answers ?? {};
  if (path === "/api/rules/evaluate") {
    const ast = parseExpression(body.expression);
    return {...evaluate(ast,answers),typeErrors:typeCheck(ast,body.fieldTypes)};
  }
  if (path === "/api/forms") {
    if (method === "POST") {
      const entry = create(crypto.randomUUID(),body.schema);
      entries.unshift(entry);
      persist();
      return {form:entry.form};
    }
    return {forms:entries.map(({form})=>({...form,questionCount:form.draftSchema.questions.length}))};
  }
  const publicPage = path.startsWith("/api/public/");
  const [id,action,vid,operation,other] = url.pathname.split("/forms/")[1].split("/");
  const entry = entries.find(e=>e.form.id===id);
  if (!entry) throw new ApiError("Form unavailable in this browser",404,{});
  const {form,versions,responses,events} = entry;
  const version = (key:string|null) => {
    const v=versions.find(v=>v.id===key);
    if (!v) throw new ApiError("No saved version",404,{});
    return v;
  };
  if (!action) {
    if (method === "DELETE") {
      entries.splice(entries.indexOf(entry),1);
      persist();
      return {};
    }
    if (!publicPage) return {form};
    const v=version(form.currentVersionId);
    return {schema:v.schema,versionId:v.id,versionNumber:v.versionNumber};
  }
  if (body.revision !== undefined && body.revision !== form.revision)
    throw new ApiError("Draft changed",409,{});
  if (action==="presence") return {presence:[]};
  if (action==="collaborators") return {collaborators:[]};
  if (action==="draft" || operation==="restore") {
    form.draftSchema=operation==="restore" ? restoreAsDraft(version(vid)) : body.schema;
    form.title=form.draftSchema.title;
    form.revision++;
    form.updatedAt=now();
    persist();
    return {form,graphIssues:validateGraph(form.draftSchema)};
  }
  if (action==="versions") return operation==="diff" ? {diff:diffVersions(version(vid),version(other))} :
    {versions:versions.map(v=>({...v,questionCount:v.schema.questions.length}))};
  if (action==="validate-graph")
    return {issues:publishErrors(body.schema).map(message=>({code:"WORKFLOW",message}))};
  if (action==="publish") {
    const errors=publishErrors(form.draftSchema);
    if (errors.length) throw new ApiError(errors.join(" | "),422,{});
    const snapshot=publish(entry);
    persist();
    return {version:snapshot};
  }
  if (action==="analytics") return {analytics:computeAnalytics(form.draftSchema,responses,events)};
  if (action==="submissions" && !publicPage) {
    const query=url.searchParams;
    const offset=Number(query.get("offset"));
    const items=responses.filter(r=>!query.has("version") || r.versionNumber===Number(query.get("version")));
    return {total:items.length,submissions:items.slice(offset,offset+Number(query.get("limit")??50))};
  }
  const v=publicPage ? version(body.versionId ?? form.currentVersionId) : null;
  const schema=v?.schema ?? form.draftSchema;
  if (action==="events") {
    events.push({id:events.length,formId:id,type:body.type,sessionId:body.sessionId,createdAt:now(),
      versionId:v!.id,metadata:{},questionKey:null});
    persist();
    return {};
  }
  const active=evaluateActiveQuestions(schema,answers);
  const validation=validateAnswers(schema,answers,active.activeQuestionIds);
  if (action==="simulate") {
    const ruleTraces=schema.questions.filter(q=>q.visibleWhen).map(q=>{
      const rule={key:q.key,label:q.label,expression:q.visibleWhen!};
      try {
        const result=evaluate(parseExpression(rule.expression),answers);
        return {...rule,result:result.value,trace:result.trace};
      } catch(err) { return {...rule,result:false,error:String(err)}; }
    });
    return {...active,validation,ruleTraces};
  }
  if (action==="submissions" && v) {
    if (!validation.valid) throw new ApiError("Check your answers",422,{errors:validation.errors});
    const key=new Headers(init.headers).get("Idempotency-Key")!;
    const previous=responses.find(r=>r.key===key);
    if (previous) return {submission:previous,replayed:true};
    const submission={id:crypto.randomUUID(),formId:id,key,versionId:v.id,versionNumber:v.versionNumber,
      submittedAt:now(),durationMs:body.durationMs,answers:Object.fromEntries(Object.entries(answers).filter(([k])=>active.activeKeys.includes(k)))};
    responses.unshift(submission);
    persist();
    return {submission,replayed:false};
  }
  throw new Error("This action needs the hosted API.");
}

export function demoCsv(id:string) {
  const rows=read().find(e=>e.form.id===id)!.responses;
  const keys=[...new Set(rows.flatMap(r=>Object.keys(r.answers)))];
  const cell=(value:unknown) => '"' + String(value??"").replace(/^\s*[=+@-]/,m=>"'" + m).replaceAll('"','""') + '"';
  const data=[["version","submitted",...keys], ...rows.map(r=>[r.versionNumber,r.submittedAt,...keys.map(k=>r.answers[k])])];
  return new Blob([data.map(row=>row.map(cell).join(",")).join("\r\n")],{type:"text/csv"});
}
