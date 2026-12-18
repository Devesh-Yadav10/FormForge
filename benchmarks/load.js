import http from "k6/http";
import { check, sleep } from "k6";
const vus = Number(__ENV.VUS || 500);
export const options = {
  scenarios: { respond: {executor:"per-vu-iterations", vus, iterations:1, maxDuration:"90s"} },
  thresholds: { http_req_duration:["p(95)<200"], http_req_failed:["rate==0"], checks:["rate==1"] }
};
export default function () {
  const base = "http://127.0.0.1:4198/api/public/forms/" + __ENV.FORM_ID;
  sleep(1.5 + Math.random()*5);
  const form = http.get(base);
  if (!check(form,{"published":r=>r.status===200})) return;
  const versionId = form.json("versionId");
  const payload = JSON.stringify({versionId,answers:{age:24}});
  const params = {headers:{"Content-Type":"application/json","Idempotency-Key":__ENV.FORM_ID+"-"+__VU}};
  const simulation = http.post(base+"/simulate",payload,params);
  check(simulation,{"visible":r=>r.status===200 && r.json("activeKeys").includes("details")});
  sleep(0.5);
  const first = http.post(base+"/submissions",payload,params);
  const retry = http.post(base+"/submissions",payload,params);
  check(first,{"created once":r=>r.status===201 && retry.status===200 &&
    r.json("submission.id")===retry.json("submission.id")});
}
