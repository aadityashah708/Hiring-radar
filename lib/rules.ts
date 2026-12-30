// All dictionaries live here so categories/phrases change without touching the engine.
export const POSITIVE_STRONG = ["we're hiring","we are hiring","now hiring","hiring engineers","looking for developers","looking for engineers","join our team","open positions","open position","remote opportunity","seeking developers","applications open","we're looking for","engineering team"];
export const NEGATIVE = ["not hiring","hiring freeze","stop hiring","hiring tips","how to get hired","interview preparation","hiring news","recruitment advice"];
export const NON_TECH = ["sales","marketing","accountant","recruiter","customer support","content writer","hr manager","office manager","bookkeeper"];
export const SCORES = { hiring: 30, weakHiring: 10, title: 25, tech: 15, remote: 10, link: 10, company: 5, negative: -50, nonTech: -40 };
export const CATEGORIES: Record<string, string[]> = {
  "AI & ML": ["AI Engineer","Machine Learning","Deep Learning","LLM","Generative AI","NLP","Computer Vision","MLOps","AI Research","RAG","AI Agent"],
  Frontend: ["React","Next.js","Vue","Angular","JavaScript","TypeScript","HTML","CSS"],
  Backend: ["Node.js","Python","Go","Java","Rust","Django","FastAPI","Express"],
  "Full Stack": ["Full Stack","Fullstack","Full-Stack","MERN","PERN"],
  Mobile: ["Android","Kotlin","Flutter","React Native","Swift"],
  DevOps: ["Docker","Kubernetes","AWS","Azure","GCP","DevOps","Cloud Engineer"],
  "Other Tech": ["Cybersecurity","Blockchain","Smart Contracts","QA Engineering","Software Engineering"],
};
export const CASE_SENSITIVE = new Set(["Go","RAG","LLM","NLP","AWS","GCP","HTML","CSS","Rust","Swift","Express"]);
export const TITLE_RE = /\b(?:(?:senior|sr\.?|junior|jr\.?|lead|staff|principal|founding)\s+)?(?:(?:ai|ml|machine learning|full[- ]?stack|front[- ]?end|back[- ]?end|mobile|android|ios|devops|cloud|data|software|qa|security|blockchain|platform|llm|nlp|react|python|node)\s+){0,2}(?:engineer|developer|scientist|researcher|architect)s?\b/i;
