import type { FormSchema } from "@dfb/engine";

/**
 * Sample job-application form used by the seed script and the demo account.
 * Branching: "Do you have previous work experience?" -> YES asks years of
 * experience, and the previous-company question only appears when
 * years > 3 (visibleWhen rule). NO goes to the college question.
 */
export const sampleJobApplication: FormSchema = {
  title: "Job Application",
  description: "Apply for a role. Conditional logic adapts the form to your background.",
  questions: [
    { id: "q_name", key: "full_name", label: "Full name", type: "text", required: true, validation: { minLength: 2 } },
    { id: "q_email", key: "email", label: "Email address", type: "email", required: true },
    { id: "q_age", key: "age", label: "Age", type: "number", required: true, validation: { min: 16, max: 100 } },
    { id: "q_country", key: "country", label: "Country", type: "single_choice", required: true, options: ["India", "United States", "United Kingdom", "Other"] },
    { id: "q_exp", key: "has_experience", label: "Do you have previous work experience?", type: "boolean", required: true },
    { id: "q_years", key: "years_experience", label: "How many years of experience?", type: "number", required: true, validation: { min: 0, max: 60 } },
    {
      id: "q_company", key: "previous_company", label: "Previous company name", type: "text",
      visibleWhen: "years_experience > 3",
      helpText: "Shown because years of experience exceeds 3.",
    },
    { id: "q_college", key: "college", label: "College / university", type: "text" },
    { id: "q_role", key: "role", label: "Role you are applying for", type: "single_choice", required: true, options: ["Frontend Developer", "Backend Developer", "Full-stack Developer", "AI Engineer"] },
  ],
  graph: {
    nodes: [
      { id: "start", type: "start", label: "Start", position: { x: 0, y: 160 } },
      { id: "n_name", type: "question", label: "Full name", questionId: "q_name", position: { x: 180, y: 160 } },
      { id: "n_email", type: "question", label: "Email", questionId: "q_email", position: { x: 360, y: 160 } },
      { id: "n_age", type: "question", label: "Age", questionId: "q_age", position: { x: 540, y: 160 } },
      { id: "n_country", type: "question", label: "Country", questionId: "q_country", position: { x: 720, y: 160 } },
      { id: "n_exp", type: "question", label: "Previous experience?", questionId: "q_exp", position: { x: 900, y: 160 } },
      { id: "c_exp", type: "condition", label: "Has experience", expression: "has_experience == true", position: { x: 1080, y: 160 } },
      { id: "n_years", type: "question", label: "Years of experience", questionId: "q_years", position: { x: 1260, y: 60 } },
      { id: "n_company", type: "question", label: "Previous company", questionId: "q_company", position: { x: 1440, y: 60 } },
      { id: "n_college", type: "question", label: "College", questionId: "q_college", position: { x: 1260, y: 280 } },
      { id: "n_role", type: "question", label: "Role", questionId: "q_role", position: { x: 1620, y: 160 } },
      { id: "submit", type: "submit", label: "Submit", position: { x: 1800, y: 160 } },
    ],
    edges: [
      { id: "e1", source: "start", target: "n_name" },
      { id: "e2", source: "n_name", target: "n_email" },
      { id: "e3", source: "n_email", target: "n_age" },
      { id: "e4", source: "n_age", target: "n_country" },
      { id: "e5", source: "n_country", target: "n_exp" },
      { id: "e6", source: "n_exp", target: "c_exp" },
      { id: "e7", source: "c_exp", target: "n_years", label: "YES" },
      { id: "e8", source: "c_exp", target: "n_college", label: "NO" },
      { id: "e9", source: "n_years", target: "n_company" },
      { id: "e10", source: "n_company", target: "n_role" },
      { id: "e11", source: "n_college", target: "n_role" },
      { id: "e12", source: "n_role", target: "submit" },
    ],
  },
};

export const DEMO_EMAIL = "demo@formbuilder.dev";
export const DEMO_PASSWORD = "demo1234";
