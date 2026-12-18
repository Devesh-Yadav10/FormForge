import { expect,it } from "vitest";
import { publishErrors, validateAnswers, FormGraph, evaluateActiveQuestions } from "../src/index";
import { updateQuestions } from "../../../apps/web/src/workflow";
import { sampleJobApplication } from "../../../apps/api/src/seed/sample";

const blank = {title:"Intake",questions:[],graph:{nodes:[
  {id:"a",type:"start" as const,label:"Start"},{id:"b",type:"submit" as const,label:"Submit"}],edges:[]}};
const q = {id:"q",key:"name",label:"Name",type:"text" as const};
it("handles creation, reordering, removal and 102-node chains",()=>{
  const questions = Array.from({length:100},(_,i)=>({...q,id:"id"+i,key:"key"+i}));
  const s = updateQuestions(blank,questions);
  expect(publishErrors(s)).toEqual([]);
  expect(new FormGraph(s.graph).topologicalOrder()).toHaveLength(102);
  expect(evaluateActiveQuestions(s,{}).activeKeys).toHaveLength(100);
  expect(publishErrors(updateQuestions(s, questions.slice(1).reverse()))).toEqual([]);
  const branch = updateQuestions(sampleJobApplication,[...sampleJobApplication.questions,q]);
  expect(publishErrors(branch)).toEqual([]);
  expect(publishErrors(updateQuestions(branch,sampleJobApplication.questions))).toEqual([]);
});
it("reports invalid rules, patterns and ranges",()=>{
  const s = updateQuestions(blank,[{...q,visibleWhen:"name > 3",validation:{pattern:"[", minLength:4,maxLength:1,customRule:"("}}]);
  expect(publishErrors(s)).toHaveLength(4);
  expect(validateAnswers(s,{name:"Ada"}).valid).toBe(false);
  expect(publishErrors({...s,questions:[q,q]}).length).toBeGreaterThan(0);
  expect(publishErrors(blank).length).toBeGreaterThan(0);
});
it("validates choices, dates, patterns and custom expressions",()=>{
  const schema = updateQuestions(blank,[
    {...q,validation:{pattern:"^[A-Z]",customRule:'name != "Bob"'}},
    {id:"d",key:"date",type:"date",label:"Date"},
    {id:"r",key:"role",type:"radio",label:"Role",options:["Lead"]},
    {id:"m",key:"tags",type:"multi_choice",label:"Tags",options:["A","B"]},
    {id:"b",key:"agree",type:"boolean",label:"Agree"}]);
  expect(publishErrors(schema)).toEqual([]);
  expect(validateAnswers(schema,{name:"Ada",date:"2024-02-29",role:"Lead",tags:["A"],agree:false}).valid).toBe(true);
  expect(validateAnswers(schema,{name:"ada",date:"2025-02-29",role:"ops",tags:["C"],agree:1}).errors).toHaveLength(5);
  expect(validateAnswers(schema,{name:"Bob"}).valid).toBe(false);
});

import { IdempotencyStore, typeCheck, parseExpression } from "../src/index";
it("shares in-flight work and permits a retry after a failure",async()=>{
  const cache = new IdempotencyStore<number>();
  let calls=0;
  const jobs=await Promise.all([1,2,3].map(()=>cache.run("id",{},async()=>++calls)));
  expect(jobs.map(j=>j.result)).toEqual([1,1,1]);
  await expect(cache.run("bad",{},()=>Promise.reject(new Error("failed")))).rejects.toThrow();
  expect(cache.has("bad")).toBe(false);
  expect(cache.size).toBe(1);
});
it("rejects malformed branches and disconnected nodes",()=>{
  const schema=structuredClone(sampleJobApplication);
  schema.graph.nodes.push({...schema.graph.nodes[0]}, {id:"orphan",type:"condition",label:"Empty"});
  schema.graph.edges.push({id:"dangling",source:"ghost",target:"orphan"});
  expect(publishErrors(schema).length).toBeGreaterThan(4);
  expect(typeCheck(parseExpression("NOT 1"),{})).toHaveLength(1);
  expect(typeCheck(parseExpression("true AND 1"),{})).toHaveLength(1);
  expect(typeCheck(parseExpression("false > true"),{})).toHaveLength(1);
  expect(typeCheck(parseExpression("1"),{})).toHaveLength(1);
  expect(evaluateActiveQuestions({...schema,graph:{nodes:[],edges:[]}},{}).activeKeys.length).toBeGreaterThan(0);
  expect(evaluateActiveQuestions({...schema,graph:{nodes:[],edges:[]},questions:[{...q,visibleWhen:"("}]},{}).hidden).toHaveLength(1);
});

it("reports incomplete question definitions and rule failures",()=>{
  const invalid = updateQuestions(blank,[{...q,type:"radio",label:"",options:["A","A"]}]);
  expect(publishErrors(invalid).length).toBeGreaterThan(1);
  expect(validateAnswers(updateQuestions(blank,[{...q,required:true}]),{name:"   "}).valid).toBe(false);
  expect(validateAnswers(updateQuestions(blank,[{...q,validation:{customRule:"("}}]),{name:"A"}).valid).toBe(false);
  expect(validateAnswers(updateQuestions(blank,[{...q,type:"email"}]),{name:"test@example.org"}).valid).toBe(true);
  expect(validateAnswers(updateQuestions(blank,[{...q,type:"number",validation:{max:2}}]),{name:3}).valid).toBe(false);
});
