// Inline goal autocomplete (D33): the grey text after the caret. Pure and client-side, with no
// network call per keystroke. The templates teach a good goal: who to find, for what, and a
// useful specific (place, size, field). Returns only the text to append, so the user's own
// casing is kept.

// Whole goals, matched as a prefix of what's typed. Order is priority.
export const GOAL_TEMPLATES = [
  // The example goals first (components/Examples.tsx), so a started example completes to itself.
  "Land a paid brand deal with an activewear brand",
  "Get a guest spot on a wellness podcast",
  "Hire a video editor for my YouTube channel",
  "Find a designer to build my coaching website",
  "Meet a nutritionist to co-create a meal plan guide",
  "Find a studio to host my first in-person workshop",
  "Meet an investor who backs creator businesses",
  "Find a lawyer to review my first sponsorship contract",
  "Find a small web design agency to rebuild our website",
  "Find a research mentor in computational biology",
  "Find a designer for our coffee brand's packaging",
  "Find a lawyer who handles small-business leases",
  "Find a therapist who works with new parents",
  "Find an accountant who works with freelancers",
  "Find a co-founder with a technical background",
  "Find a summer internship in product design",
  "Hire a contractor to renovate my kitchen in Austin",
  "Hire a fractional CFO for our startup",
  "Hire a freelance developer to build our booking app",
  "Hire an illustrator for a children's book",
  "Meet a seed investor who backs consumer apps",
  "Meet a mentor who has run a product team",
  "Meet a hiring manager at a climate tech company",
  "Get a guest spot on a small-business podcast",
  "Get an intro to a recruiter at a design studio",
  "Get a job as a data analyst at a healthcare company",
  "Get a referral for a software engineering role",
  "Get my first paid brand deal with an indie skincare brand",
  "Land a summer internship at a design studio",
  "Talk to a doctor who specializes in sports injuries",
  "Collaborate with a YouTuber who reviews kitchen gear",
  "Partner with a local gym to run our nutrition workshops",
  "Raise a pre-seed round for our edtech startup",
  "Book a speaking slot at a marketing conference",
];

// Noun phrases a goal often reaches after a verb ("I want to talk to a podcast host…"),
// matched against the last few words typed.
const PHRASES = [
  "web design agency to rebuild our website",
  "designer for our coffee brand's packaging",
  "developer who has built apps for startups",
  "contractor to renovate my kitchen in Austin",
  "seed investor who backs consumer apps",
  "angel investor who backs climate startups",
  "podcast about small business",
  "podcast host who interviews founders",
  "research mentor in computational biology",
  "mentor who has run a product team",
  "paid brand deal with an indie skincare brand",
  "brand deal with a fitness apparel company",
  "internship in product design",
  "hiring manager at a climate tech company",
  "head of partnerships at a fintech startup",
  "lawyer who handles small-business leases",
  "therapist who works with new parents",
  "accountant who works with freelancers",
  "recruiter at a design studio",
  "co-founder with a technical background",
  "recruiter who hires software engineers",
  "editor at a food magazine",
  "journalist who covers small business",
];

// Endings that make a thin goal specific, by the role it names.
const ENDINGS: { re: RegExp; ending: string }[] = [
  { re: /\b(designer|illustrator|photographer|branding)$/, ending: "for our coffee brand's packaging" },
  { re: /\b(developer|engineer|programmer|cto)$/, ending: "who has built apps for startups" },
  { re: /\b(contractor|plumber|electrician|architect|builder)$/, ending: "in Austin who can start this month" },
  { re: /\b(investor|vc|angel)$/, ending: "who backs early-stage consumer apps" },
  { re: /\b(mentor|advisor|adviser|coach)$/, ending: "who has worked with early-stage startups" },
  { re: /\b(lawyer|attorney|accountant|cpa)$/, ending: "who works with small businesses" },
  { re: /\b(job|role|position|internship)$/, ending: "at a healthcare company in Chicago" },
  { re: /\b(podcast|show|newsletter)$/, ending: "about small business" },
  { re: /\b(therapist|counselor|doctor|dentist)$/, ending: "who is taking new patients nearby" },
  { re: /\b(collaborator|co-founder|cofounder)$/, ending: "with a technical background" },
  { re: /\b(intro|referral)$/, ending: "to someone at a company I want to work at" },
  { re: /\b(agency|studio|firm)$/, ending: "that has worked with consumer brands" },
];

const MIN = 2;          // characters typed before anything is suggested
const MAX_TYPED = 160;  // past this the goal is the user's own; stop guessing

export function suggestGoal(typed: string, max = 500): string {
  const text = typed.replace(/^\s+/, "");
  if (text.length < MIN || text.length > MAX_TYPED || /\n/.test(text)) return "";
  const low = text.toLowerCase();
  const fits = (s: string) => (s && typed.length + s.length <= max ? s : "");

  // 1. A whole template that starts with what's typed.
  const t = GOAL_TEMPLATES.find(g => g.length > text.length && g.toLowerCase().startsWith(low));
  if (t) return fits(t.slice(text.length));

  // 2. A phrase that starts with the last few words (keeps a partial last word).
  const words = text.split(/\s+/);
  for (let k = Math.min(5, words.length); k >= 1; k--) {
    const tail = words.slice(-k).join(" ").toLowerCase() + (/\s$/.test(text) ? " " : "");
    if (tail.trim().length < 3) continue;
    const p = PHRASES.find(ph => ph.length > tail.length && ph.startsWith(tail));
    if (p) return fits(p.slice(tail.length));
  }

  // 3. A guiding ending once the goal names a role but nothing specific yet.
  if (words.filter(Boolean).length <= 6) {
    const end = ENDINGS.find(e => e.re.test(low.trimEnd()));
    if (end) return fits((/\s$/.test(text) ? "" : " ") + end.ending);
  }
  return "";
}

// The example suggestion shown in the empty goal field (06 § Components → GoalInput).
export type SuggestPhase = "pause" | "typing" | "hold" | "deleting";

// What the empty goal field draws in place of its placeholder. `ghost` is the example text,
// and Tab or a click accepts it only while it is non-empty. `caret` is the typing caret of the
// running cycle (unfocused, before or while the example types). The placeholder is hidden only
// when one of the two is drawn, so the field is never blank.
export function goalGhost(s: { goal: string; focused: boolean; active: boolean; phase: SuggestPhase; text: string; example: string }): { ghost: string; caret: boolean } {
  if (s.goal) return { ghost: "", caret: false };
  const shown = s.phase === "hold" ? s.example : s.phase === "pause" ? "" : s.text;
  // Focused: freeze the example in full, so Tab accepts exactly what is shown.
  const ghost = s.focused ? (shown ? s.example : "") : shown;
  return { ghost, caret: !s.focused && s.active && s.phase !== "hold" };
}
