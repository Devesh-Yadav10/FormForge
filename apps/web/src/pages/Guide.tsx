import { useState } from "react";
import { Link } from "react-router-dom";
import { getUser } from "../api";
import "./guide.css";

const chapters = [
  ["start","Create a form"],["questions","Questions & validation"],["workflow","Workflow graph"],
  ["rules","Write rules"],["test","Simulator & traces"],["publish","Publish & restore"],
  ["responses","Responses & analytics"],["team","Sharing & deletion"],["help","Troubleshooting"],
];

function BranchExample() {
  const [experienced, setExperienced] = useState(true);
  const [years, setYears] = useState(4);
  return <div className="branch-demo">
    <div className="row spread"><strong>Have you worked before?</strong>
      <div className="row">{[true,false].map(value =>
        <button key={String(value)} aria-pressed={value === experienced} className={value === experienced ? "primary" : ""}
          onClick={() => setExperienced(value)}>{value ? "Yes" : "No"}</button>)}</div>
    </div>
    {experienced && <label className="row">Years of experience
      <input type="range" min={0} max={10} value={years} onChange={e => setYears(Number(e.target.value))} />
      <strong>{years}</strong></label>}
    <div className="diagram" aria-hidden="true">
      <div>Start &darr; Experience</div>
      <strong>has_experience == true</strong>
      <div className="paths">
        <div className={experienced ? "taken" : ""}><b>YES</b>Years of experience
          <span>years &gt; 3</span>
          <div>{years > 3 ? "YES: Previous company" : "NO: Skip company"}</div>
        </div>
        <div className={!experienced ? "taken" : ""}><b>NO</b>Education</div>
      </div>
      <strong>Submit</strong>
    </div>
    <p aria-live="polite"><b>Visible questions</b> &middot; Experience
      {experienced ? (years > 3 ? " / Years / Previous company" : " / Years") : " / Education"}</p>
  </div>;
}

function jump(event: React.MouseEvent<HTMLAnchorElement>) {
  if (import.meta.env.MODE !== "demo") return;
  event.preventDefault();
  document.getElementById(event.currentTarget.hash.slice(1))?.scrollIntoView();
}

export function GuidePage() {
  const signedIn = !!getUser();
  return <main className="wide guide">
    <aside><nav aria-label="Guide chapters"><strong>On this page</strong>
      {chapters.map(([id,label],i) => <a onClick={jump} key={id} href={"#"+id}><span>0{i+1}</span>{label}</a>)}
    </nav></aside>
    <article>
      <header>
        <small>FORMFORGE &nbsp; / &nbsp; USER GUIDE</small>
        <h1>Build a form that adapts to answers</h1>
        <p>Follow a job application from the first question to the first response. Try the example below to see how each answer changes the next step.</p>
        <div className="row"><Link className="button" to={signedIn ? "/" : "/login"}>{signedIn ? "Open forms" : "Log in or register"}</Link>
          <a onClick={jump} href="#workflow">Try the branching example &darr;</a></div>
      </header>

      <section id="start"><h2>01 &nbsp; Create a form</h2>
        <ol><li>On the login page, select <b>Register</b>. Use a name, email and password of at least eight characters. Log in with your email and password on future visits.</li>
          <li>Under <b>Your forms</b>, enter <em>Job application</em> and select <b>Create form</b>. Add a short description that explains who should respond.</li>
          <li>Click a question type to append it, or drag a type onto a question to insert it there. Use the drag handle or Up and Down to reorder. Delete on a question removes that question only.</li>
          <li>Select <b>Save draft</b> to keep your work. For a new form, <b>Save and open workflow</b> and <b>Save and simulate</b> also create a saved draft.</li></ol>
        <p className="tip">A new form stays in the builder until you save or publish. Press Escape or select All forms for the exit choices. Close the dialog to keep editing. Refreshing or closing the browser can only show the browser&rsquo;s own warning.</p>
      </section>

      <section id="questions"><h2>02 &nbsp; Questions and validation</h2>
        <p>The <b>label</b> is the question people read. The <b>key</b> is its unique name in answers and rules. Begin with a letter or underscore, then use letters, digits or underscores. Update every rule that references a renamed key.</p>
        <div className="tableWrap"><table><thead><tr><th>Type</th><th>What to configure</th></tr></thead><tbody>
          <tr><td>text / textarea</td><td>One line or several. Use minimum and maximum character counts or a regex pattern.</td></tr>
          <tr><td>number</td><td>Use numeric bounds. A minimum of 0 allows zero and excludes negative values.</td></tr>
          <tr><td>email / date</td><td>Use a valid email address or a calendar date. Dates are stored as YYYY-MM-DD.</td></tr>
          <tr><td>radio / single_choice</td><td>Multiple choice shows radio buttons. Dropdown shows a menu. Both let the respondent pick one option.</td></tr>
          <tr><td>multi_choice</td><td>Checkboxes allow multiple selections. Enter unique options separated by commas.</td></tr>
          <tr><td>boolean</td><td>Yes stores true and No stores false. Use these values without quotes in rules.</td></tr>
        </tbody></table></div>
        <p><b>Required</b> applies when a question is visible. An empty optional field skips validation. For a six-digit text code, enter <code>^[0-9]&#123;6&#125;$</code> without slash delimiters. Patterns use RE2 syntax, which excludes backreferences and lookaround.</p>
        <p><b>Visible when</b> shows a question only if its rule is true. A <b>custom validation rule</b> checks a supplied answer. For example, <code>years &gt;= 0 AND years &lt;= 60</code> rejects values outside that range.</p>
      </section>

      <section id="workflow"><h2>03 &nbsp; Build a workflow graph</h2>
        <p>A node is a step. An edge is a connection that points to the next step. Start is the entry, questions collect answers, conditions choose a branch, and Submit ends a path.</p>
        <h3>Try the example</h3>
        <p>Switch between Yes and No. With Yes selected, move the slider from 3 to 4. Only the highlighted path is active. This example saves no data.</p>
        <BranchExample />
        <h3>Recreate it in the editor</h3>
        <p>Add these questions in order. Mark the first answer required and set the minimum for Years to zero.</p>
        <div className="tableWrap"><table><thead><tr><th>Label</th><th>Key</th><th>Type</th></tr></thead><tbody>
          <tr><td>Have you worked before?</td><td><code>has_experience</code></td><td>boolean</td></tr>
          <tr><td>Years of experience</td><td><code>years</code></td><td>number</td></tr>
          <tr><td>Previous company</td><td><code>company</code></td><td>text</td></tr>
          <tr><td>Education</td><td><code>education</code></td><td>textarea</td></tr>
        </tbody></table></div>
        <ol>
          <li>Save the draft and open <b>Workflow graph</b>. Drag nodes apart. Use the controls to zoom and fit the graph. Select an unwanted connection and press Delete or Backspace. Keep Start to Experience and Education to Submit. Remove the other automatic connections.</li>
          <li>Click <b>+ Condition node</b> and enter <code>has_experience == true</code>. Move it below Experience. Add a second condition with <code>years &gt; 3</code> below Years. Double-click a condition to edit its expression.</li>
          <li>Drag from the bottom handle of Experience to the top handle of the first condition. Leave the edge label blank for ordinary connections.</li>
          <li>Connect the first condition to Years with label <b>YES</b>, and to Education with <b>NO</b>. Connect Years to the second condition with a blank label.</li>
          <li>Connect the second condition to Previous company with <b>YES</b>, and directly to Submit with <b>NO</b>. Connect Previous company to Submit with a blank label.</li>
          <li>Click <b>Validate graph</b>. Fix each reported issue and click <b>Save graph</b> before leaving. Check your connections again after adding, moving or removing questions.</li>
        </ol>
        <p className="tip">For a single optional follow-up, keep the automatic path and use Visible when. For different sets of questions, use a condition node. If you use both, the question must be reached and its visibility rule must pass.</p>
      </section>

      <section id="rules"><h2>04 &nbsp; Write and test rules</h2>
        <p>Use field keys and literal values. Quote text such as <code>"India"</code>. Leave numbers and booleans unquoted. Comparisons use <code>== != &gt; &lt; &gt;= &lt;=</code>. For checkboxes, <code>skills == "SQL"</code> checks whether SQL is selected.</p>
        <p>Comparisons bind before NOT, followed by AND, then OR. Use parentheses to make groups clear. A comparison with an unanswered field returns false, including <code>!=</code>.</p>
        <pre><code>{'(age >= 18 AND country == "India") OR experience > 3'}</code></pre>
        <p>Open {signedIn ? <Link to="/rules">Rules playground</Link> : "Rules playground after login"}, choose the first example and paste these answers into <b>Answers (JSON)</b>. Click <b>Evaluate</b>.</p>
        <pre><code>{'{"age": 21, "country": "India", "experience": 2}'}</code></pre>
        <p>The left group is true, so OR skips the experience check. Change age to 17 to get false. Now raise experience to 4 and the right side makes the result true. Match JSON types to the fields and resolve any type warnings before copying a rule into your form.</p>
      </section>

      <section id="test"><h2>05 &nbsp; Simulator and execution traces</h2>
        <p>Open <b>Simulator</b> on the saved draft. Enter sample answers and watch visible questions, hidden reasons, and validation results update. Simulation creates no response.</p>
        <ul><li><b>TRUE / FALSE</b> show the result of each evaluated rule or comparison.</li>
          <li><b>NOT_EVALUATED</b> marks a branch that was never reached or an expression skipped because the result was already known.</li>
          <li>Test No, Yes with 3 years, then Yes with 4 years. Expect Education only on No and Previous company only above 3 years. Also try a missing required answer and a negative number.</li></ul>
      </section>

      <section id="publish"><h2>06 &nbsp; Publish, share and restore</h2>
        <p><b>Publish version</b> saves your latest edits and checks the workflow. Resolve errors before sharing. Use <b>Open published form</b> and copy its URL, or open Public form on the dashboard. Visitors can respond without an account.</p>
        <p>Draft edits leave the current public version unchanged. A respondent who opens version 1 and submits after version 2 is published still answers version 1. Retry a failed submission in the same tab so the app can recognize a repeated attempt.</p>
        <p>Open <b>Versions</b> to find the live snapshot. With two or more versions, pick a pair and click <b>Diff</b> to see changed questions, rules and workflow status. <b>Restore as draft</b> replaces the current draft. Save a copy of needed edits first, then simulate and publish the restored draft to make it live.</p>
      </section>

      <section id="responses"><h2>07 &nbsp; Responses and analytics</h2>
        <p>Open <b>Submissions</b> to inspect timestamps, version numbers and answers by key. Type a positive version number to filter, clear it for all versions and use Prev or Next to page through responses. Export all CSV ignores the version filter and includes up to the latest 10,000 responses.</p>
        <p><b>Analytics</b> shows starts, completions, average time, daily totals, branch use, drop-off and popular answers. Starts and views depend on recorded events. Missing events can make rates incomplete. Branch counts use the current draft rules and can differ from past versions. Use version-filtered responses for historical checks.</p>
      </section>

      <section id="team"><h2>08 &nbsp; Sharing, drafts and deletion</h2>
        <p>To invite an editor, save your form, enter their registered email in <b>Collaborators</b> and click <b>Invite editor</b>. This grants access in their dashboard. Share the public link instead when someone only needs to respond.</p>
        <p>Editors can change drafts, restore and publish. Viewers can inspect the form and responses. Only owners can invite or delete. Editing now shows recent activity. If another person saves first, copy your unsaved edits before reloading and applying them to the updated draft.</p>
        <p>On a new form, <b>Delete form</b> in the exit dialog discards the local copy. On a saved draft, deletion asks for confirmation. For published forms, <b>Discard changes</b> leaves saved data intact. To remove a saved form completely, choose Delete form on its card or in the builder, then Delete permanently. This removes all versions and responses.</p>
        <p>Use the theme button to switch between light and dark. The preference stays in this browser even when you log out.</p>
      </section>

      <section id="help"><h2>09 &nbsp; Troubleshooting</h2>
        <details><summary>Why does a question disappear?</summary><p>Check its path from Start, the YES and NO labels, and its Visible when rule. Use a field answered earlier in the path. Inspect Hidden questions in Simulator.</p></details>
        <details><summary>Why can&rsquo;t I publish?</summary><p>Use one Start and one Submit. Connect every question, remove loops, give each condition one YES and one NO, and ensure every path ends at Submit. Check duplicate keys, empty choices, unknown fields and mismatched types.</p></details>
        <details><summary>Why does my public link show older questions?</summary><p>Save the graph, publish a new version and reopen the public link in a fresh tab. A saved draft alone does not update the public form.</p></details>
      </section>
    </article>
  </main>;
}
