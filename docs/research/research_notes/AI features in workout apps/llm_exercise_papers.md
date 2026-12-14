# LLM-generated exercise programs and AI fitness coaching: the scientific literature, 2023–2026

Scope note: these notes cover papers on large language models writing exercise or resistance-training programs and acting as coaches, plus the closest wearable-data LLM work. Status labels used below: **[PR]** means peer-reviewed. **[Preprint]** means a preprint not yet peer-reviewed. **[Via review]** means the details come from the 2026 JSSM systematic review (Wu et al.) and the primary paper was not opened. Most primary studies are small, use made-up trainees, and test model versions that are now old (GPT-3.5, GPT-4, Gemini 1.0). Only one study tested a Claude model on exercise prescription directly, and one more measured how consistent its output was.

## Q1. How do expert raters judge LLM-written training programs against guidelines (volume, intensity, progression, safety, individualisation)? What errors are common?

### Takeaway
Across about 50 studies, experts usually rate LLM programs as plausible and broadly in line with ACSM/NSCA guidance. The same gaps keep appearing: missing or vague dose (load, set endpoint/RIR), progression that is missing or never explained, weak screening, contraindication and monitoring content, and little real tailoring to training experience, sex or health status. Quality rises a lot when the prompt carries detailed user data. Raters often disagree with each other (Fleiss' kappa about 0.05–0.22 in one study), so differences between models are fragile. Every study concludes that a qualified professional should review the plans before use.

### Cited Findings

**Best single overview (peer-reviewed systematic review)**
- **[PR]** Wu J, Yu X, Ho IMK, Poon ET-C, Yang X, Liu H. "Large Language Model–Generated Exercise Prescriptions and Training Plans: A Systematic Review of Content Evaluation and Implementation Evidence." *J Sports Sci Med* 2026;25:1078–1108. doi:10.52082/jssm.2026.1078. The review was preregistered (PROSPERO CRD420261306360) and follows PRISMA 2020. Searches ran to Oct 2026. From 9,828 records it included 52 reports: 12 on training plans and 40 on exercise prescriptions. Of these, 47 evaluated generated content and 6 examined implementation. The synthesis is narrative only: studies were too varied for a meta-analysis, and no certainty-of-evidence rating was given. — [JSSM full text](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Common errors the review reports:
  - **Volume/dose:** often unspecified or incomplete.
  - **Intensity:** low agreement with experts on intensity and safety decisions (stable-angina study). Moderate- and high-intensity prescriptions drew more concern than low-intensity work (swimming study).
  - **Progression:** often missing or unexplained (Kamel; Akrimi; Dergaa; Xu; Ozturk).
  - **Safety:** contraindication assessment and monitoring often incomplete. Plans often contained safety language that was generic rather than specific to the case.
  - **Individualisation:** plans often lacked differentiation by experience, goal or health status.
  - The review stresses that "favourable expert ratings, readability, and guideline agreement do not establish training or health outcomes." — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- The review's overall conclusion: "Current evidence does not support using LLMs to replace qualified coaches, exercise professionals or healthcare professionals." It says LLM drafts need professional review. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**Resistance-training and hypertrophy studies (most relevant to a strength app)**

**Washif et al. 2024 [PR]**
- Citation: Washif JA, Pagaduan J, James C, Dergaa I, Beaven CM. "Artificial intelligence in sport: Exploring the potential of using ChatGPT in resistance training prescription." *Biology of Sport* 2024;41(2):209–220. doi:10.5114/biolsport.2024.132987. A short communication. — [Termedia](https://termedia.pl/Artificial-intelligence-in-sport-Exploring-the-potential-of-using-r-nChatGPT-in-resistance-training-prescription,78,51817,1,0.html)
- Method: GPT-3.5 and GPT-4 (July 2023) wrote 12-week strength programs for hypothetical intermediate and advanced trainees. Experienced authors compared the programs with the NSCA textbook.
- Volume and load:
  - GPT-3.5 gave 2–4 sets of 4–8 reps at 70–85% 1RM.
  - GPT-4 (advanced) gave 3–6 sets of 3–12 reps, progressing from 70–80% to 90–95% in a block-periodised plan (accumulation, intensification, realisation).
- Rest: GPT-3.5 prescribed 90–120 s in every phase, which the authors judged suboptimal for strength. GPT-4 varied rest from 60 to 300 s.
- Omissions: low-load (<60%) training, blood-flow restriction, cluster sets, drop sets and supersets.
- Female prompts produced near-identical plans to male ones.
- The paper does not address safety or warm-up.
- Conclusion: the programs were "realistic and credible" but likely need fine-tuning. ChatGPT is a supplement, not a replacement.

**Havers et al. 2025 [PR]**
- Citation: Havers T, Masur L, Isenmann E, Geisler S, Zinner C, Sperlich B, Düking P. "Reproducibility and quality of hypertrophy-related training plans generated by GPT-4 and Google Gemini as evaluated by coaching experts." *Biology of Sport* 2025;42(2):289–329. doi:10.5114/biolsport.2025.145911. — [Termedia](https://www.termedia.pl/Reproducibility-and-quality-of-hypertrophy-related-training-plans-generated-by-GPT-4-and-Google-Gemini-as-evaluated-by-coaching-experts,78,55336,1,1.html)
- Method:
  - Models: GPT-4 (via Copilot) and Gemini 1.0 Pro, queried in Feb 2024.
  - Prompts: a little-information prompt and a detailed one (25-year-old advanced male with 1RMs, equipment, preferences and a prior plan). Each was entered twice per model, giving 8 plans.
  - Raters: 12 coaching experts (mean 11.3 years' experience) rated 28 items on 1–5 scales.
- Reproducibility: identical prompts gave similarly rated plans on 27 of 28 items. The exception was "set endpoint", which one GPT-4 repeat included and the other omitted.
- Model comparison: GPT-4 was rated higher than Gemini on exercise selection and order, intensity, rep range, volume, rest and set endpoint.
- Effect of input detail: detailed prompts improved both models. Advanced methods, time under tension, recovery and nutrition were mostly absent with little input.
- Errors found:
  - One plan said to train each muscle twice weekly but programmed it once weekly.
  - Intensity was missing from little-input plans.
  - Testing and monitoring were rarely addressed.
  - Exercise technique and health screening scored poorly.
  - Equipment feasibility needed checking.
- Inter-rater reliability: Fleiss' kappa was 0.046–0.216, which is low.
- Conclusion: a coach "cannot currently be replaced".
- Limitations: one fictitious profile, 8 plans, and LLM-cited references were not verified.

**Havers et al. 2025, second paper [PR, details partly from search snippet]**
- A follow-up in *Biology of Sport* had 10 experienced coaches rate plans from GPT-3.5 (ChatGPT and Copilot) and Gemini against 27 criteria.
- Gemini beat GPT-3.5 on only 2 of 27 criteria for hypertrophy plans.
- Plans omitted advanced methods such as blood-flow restriction. Individualisation was limited, and expert supervision was judged "crucial." — [Termedia, Biol Sport 56339](https://www.termedia.pl/A-professional-assessment-of-training-plans-for-muscle-hypertrophy-and-maximal-strength-developed-by-generative-artificial-intelligence,78,56339,1,1.html)

**Genç et al. 2026 [PR]**
- Published in *BMC Sports Sci Med Rehabil*. Compared GPT-3.5, GPT-4o and GPT-4.1 on a hypertrophy plan, using prompts written by 7 experts.
- GPT-4.1 was rated higher than GPT-4o and GPT-3.5. The authors say the plans had "acceptable methodological quality", possibly comparable to less experienced coaches, but individualisation was limited. — [Springer PDF](https://link.springer.com/content/pdf/10.1186/s13102-025-01409-7.pdf); [JSSM review](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**Kamel et al. 2025 [Via review]**
- Published in *ACSM's Health & Fitness Journal*. ChatGPT wrote 8 programs for one fictional woman (4 goals × 2 experience levels), checked against ACSM guidance.
- Explicit loading guidance was absent, and plans differed little by training experience. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**Z. Yang et al. 2026 [PR, via review]**
- Published in *Biology of Sport*. A crossover study of how much input detail ChatGPT gets.
- More detailed input improved personalisation, safety advice, feasibility and overall ratings. The effectiveness rating did not change significantly, and outputs still varied between runs. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext); [Termedia](https://www.termedia.pl/More-details-less-variability-A-crossover-design-study-on-the-impact-of-information-granularity-on-ChatGPT-s-training-program-stability,78,56667,1,0.html)

**Other domains (same pattern)**

**Zaleski et al. 2024 [PR]**
- Citation: "Comprehensiveness, Accuracy, and Readability of Exercise Recommendations Provided by an AI-Based Chatbot: Mixed Methods Study." *JMIR Med Educ* 2024. doi:10.2196/51308. — [JMIR](https://mededu.jmir.org/2024/1/e51308)
- Method: ChatGPT (Mar 2023) answered exercise questions for 26 populations that have ACSM recommendations.
- Results:
  - Comprehensive: 41% (107/260).
  - Accurate: 91% (146/161).
  - Most inaccuracies (8/15) were failures to mention that a medical check is needed before starting.
  - Readability was college level.
  - The answers favoured aerobic exercise and showed possible bias against older people and people with disabilities.

**Running and swimming plans**
- Düking et al. 2024 [PR], *JSSM*: ChatGPT running plans for novices were "not rated optimal" by coaching experts but improved with more input. Even the most detailed plan needed modification. — [ResearchGate](https://www.researchgate.net/publication/378641691_ChatGPT_Generated_Training_Plans_for_Runners_are_not_Rated_Optimal_by_Coaching_Experts_but_Increase_in_Quality_with_Additional_Input_Information); [JSSM review](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Petreça et al. 2025 [Via review]: 16 coaches found errors in volume, intensity and race strategy. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Puce et al. 2026 [Via review]: 23 coaches and 36 swimmers were more concerned about moderate- and high-intensity work than low-intensity work. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**General-population questions and clinical populations**
- D'hoe et al. 2026 [Via review], *JSSM*: ChatGPT-3.5 answers to 9 common exercise questions were rated higher than personal trainers' answers on 6 of 9. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Dergaa et al. 2024 [Via review], *Biology of Sport*: GPT-4 exercise prescriptions were generally safe but had incomplete contraindication, monitoring and progression content. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Akrimi et al. 2025 [Via review], type 2 diabetes, GPT-4o: same gaps. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Hüzmeli & Akkuş 2026 [Via review], stable angina: 80 LLM prescriptions had low agreement with experts on intensity and safety decisions. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**Model comparisons that include Claude**
- **Rheumatology, 2026 [PR, from abstract snippet only]:**
  - Published in *BMC Sports Sci Med Rehabil*, PubMed 43015896. Compared three LLMs on personalised adapted physical activity prescriptions in rheumatology.
  - Claude 4.5 had the highest mean total score, above Gemini 2.0 Pro (17.67 ± 2.83) and ChatGPT-4o (16.65 ± 3.33).
  - Inter-rater agreement was poor, and no model fully met clinical standards without supervision.
  - — [Springer](https://link.springer.com/article/10.1186/s13102-026-01995-0); [PubMed](https://pubmed.ncbi.nlm.nih.gov/43015896/)
- **Lee 2026 [PR]:**
  - Citation: "Cross-Model Consistency of AI-Generated Exercise Prescriptions: A Repeated Generation Study Across Three Large Language Models." *Int J Med Inform* 2026. Also on arXiv 2604.19598.
  - Method: GPT-4.1, Claude Sonnet 4.6 and Gemini 2.5 Flash each generated 20 outputs for 6 scenarios at temperature 0.
  - Unique outputs: 100% (GPT-4.1), 70% (Claude), 27.5% (Gemini).
  - Mean semantic similarity: 0.955, 0.903 and 0.950 respectively. Claude was significantly the lowest.
  - Safety-language scores hit the ceiling for all three (3.93–3.99/4), so they could not separate the models.
  - The paper measured how the text behaved, not clinical accuracy.
  - — [arXiv](https://arxiv.org/abs/2604.19598); [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

### Inferences
- Detailed context matters most. Every study that varied input detail found better plans with richer input (Havers, Düking, Z. Yang). An app that sends the model structured history, such as recent loads/1RMs, equipment, frequency, injuries and experience, should beat free-text prompting.
- The most common gaps are things an app can enforce in a structured output schema. For each exercise, require:
  - load or %1RM/RPE
  - set endpoint (RIR)
  - rest
  - weekly volume per muscle
  - an explicit progression rule
  - a deload

  An internal-consistency check should then catch errors such as "twice weekly" stated but once programmed.
- The model rankings (GPT-4 > Gemini; Claude 4.5 top in rheumatology) come from single small studies with low rater agreement. They should not drive model choice.
- Claude Sonnet 4.6 varied more between runs at temperature 0 than GPT-4.1 did. Weekly review suggestions may therefore differ from run to run. Caching outputs, using deterministic rule checks, or showing changes as a diff would hide or contain that variation.

### Gaps
- No study found that evaluates any Claude model specifically on resistance-training program design, and none on Claude Opus/Sonnet 4.x-era hypertrophy or strength plans.
- No study measured how well LLMs **adjust** an existing program from logged training history, which is the planned weekly-review feature. Studies only rate one-off plan generation.
- Most studies use one or a few fictitious profiles. None reports error rates per prescription variable across many real users.
- The full texts of Genç 2026, Kamel 2025, D'hoe 2026 and the rheumatology study were not opened. Their figures come from the systematic review or search snippets.

## Q2. Are there RCTs or field studies of LLM/AI coaches for physical activity or strength training (adherence, strength outcomes, satisfaction vs. human coaches or static programs)?

### Takeaway
The evidence is thin and weak. Only a handful of small, often poorly controlled trials test LLM-written programs in real people. The best strength-related trial (children, n=91) found ChatGPT-4 programs, reviewed by experts, better than no training but worse than expert-designed programs on several strength and power measures. The best LLM coaching field study (Bloom, n=54, 4 weeks) found much more app engagement but no difference in measured physical activity. No completed RCT tests an LLM coach for adult strength training against a human coach or a static program.

### Cited Findings

**Tuncal et al. 2026 [PR]**
- Citation: Tuncal S, Sert V, Gelen E, Yildiz S. "Effects of ChatGPT generated resistance training on physical fitness in 11–12-year-old children: A randomized controlled trial." *J Sports Sci* 2026. doi:10.1080/02640414.2026.2775744. — [Europe PMC record](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:43155981%20AND%20SRC:MED&resultType=core&format=json); [PubMed](https://pubmed.ncbi.nlm.nih.gov/43155981)
- Design: 91 children were randomised to three arms:
  - an expert-designed program
  - a ChatGPT-4 program (built through researcher-guided prompting and reviewed by two PhD exercise scientists)
  - a control group
- Training was twice weekly for 10 weeks, with 90% adherence.
- Results:
  - The expert group beat control on all outcomes. It also beat the AI group on several measures: strength, muscular endurance, jumping and change of direction.
  - The AI group beat control on everything except the 20 m sprint.
- Conclusion: AI programs "should not be considered equivalent to expert-designed programmes."

**Wu et al. 2026 review: the six implementation studies [Via review]**
- The review rates all six as small and methodologically limited:
  - **Aydemir 2025, *JMIR Hum Factors*:** autistic children, n=26. Large parent-reported activity gains, but parents knew which group they were in, and the package included parent training.
  - **Philuek 2025:** n=9 overweight adults, 8 weeks. BMI differed, p=0.020; body weight did not, p=0.300.
  - **Dong 2026:** university PE, one class per arm, no cluster adjustment. Mixed results, with back strength favouring the control group (−27.4 kgf), and 3 minor adverse events.
  - **Negra 2026:** ChatGPT eccentric program for U14 tennis, n=24, not randomised. Change-of-direction time improved, and there were no injuries.
  - **Masagca 2025:** AI vs human calisthenics program, n=87, not randomised, with baseline imbalance. The results cannot be interpreted.
  - **Larbi 2026, FysBot:** single-arm, 36 enrolled, 13 with complete data. No significant change in activity, p=0.22, and engagement declined.
- The review concludes that these do not establish "consistent comparative benefit, sustained effectiveness, or the safety of autonomous exercise prescription." — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**GPTCoach (Jörke et al.) [PR, CHI 2025]**
- An LLM chatbot that runs the onboarding conversation of an evidence-based coaching program. It uses motivational-interviewing strategies and calls tools on wearable data.
- Evaluated in a single-session lab study: 16 participants used their own 3 months of self-tracking data. They found the guidance personalised and actionable.
- No behavioural outcomes were measured. — [Stanford HCI](https://hci.stanford.edu/publications/paper.php?id=519); [arXiv 2405.06061](https://arxiv.org/abs/2405.06061)

**Bloom (Jörke et al.) [details from secondary sources]**
- An app that pairs the GPTCoach LLM coach ("Beebo") with conventional UI-based behaviour-change features. Tested in a 4-week randomised field study, N=54, against a no-LLM control.
- Results:
  - App usage time was about 5× higher in the LLM arm.
  - Mean physical activity was comparable between arms.
  - Physical activity mindset and satisfaction shifted.
- Jörke: "it wasn't a whole lot more exercise. It was a change in mindset." — [Stanford HAI news](https://hai.stanford.edu/news/an-ai-health-coach-could-change-your-mindset); [arXiv 2605.06901](https://arxiv.org/pdf/2605.06901). The primary Bloom paper was not located, so venue and exact statistics are unverified.

**Pre-LLM AI coaching, for context [PR]**
- Hassoon et al. 2021, *npj Digital Medicine*: a three-arm pilot RCT in cancer survivors. Arms were a voice AI coach, a text-message AI coach and an education control. The text arm increased activity, but the change did not differ significantly from control. — [Nature](https://www.nature.com/articles/s41746-021-00539-9)

**Systematic review of NLP chatbot RCTs [PR]**
- Published in *JMIR mHealth uHealth* 2025. Covers chatbot RCTs for diet, physical activity and smoking.
- Effectiveness was "inconsistent" in adults, and there was no evidence of effect in children. — [JMIR mHealth](https://mhealth.jmir.org/2025/1/e66403)

**Ongoing trial**
- NCT07832097: a 2-arm RCT of a smartphone chatbot (reminders, monitoring, schedule adjustment, feedback) for adherence to a 12-week home exercise program in adults aged 60+. Primary outcome is adherence. No results yet. — [ClinicalTrials.gov](https://clinicaltrials.gov/study/NCT07832097)

**Population survey [Preprint]**
- A US medRxiv survey (May 2026) of adults using LLMs to support exercise. It concludes that randomised or quasi-experimental designs are needed to know whether LLM use changes exercise behaviour. — [medRxiv](https://www.medrxiv.org/content/10.64898/2026.05.01.26352211v1.full). The full text was blocked (403), so sample size and prevalence are not captured here.

### Inferences
- The best current evidence suggests LLM programs beat doing nothing but may be worse than expert programs on strength and power. That fits a design where the LLM drafts within rules and the user (or a rule engine) checks the draft.
- An LLM coach may raise engagement and satisfaction without, on its own, raising training volume (Bloom). Adherence claims for an LLM review feature would need the app's own measurement, such as an A/B test of sessions completed per week.

### Gaps
- No adult RCT was found that compares an LLM coach with a human coach or a static program for strength gain, hypertrophy or adherence.
- No long-term (>12-week) outcome data.
- Adverse events are rarely reported (Dong 2026 is an exception).
- No trial of an LLM that *adapts* a program week to week from logged data.

## Q3. How well do LLMs summarise or interpret personal training and wearable data? Accuracy and failure modes

### Takeaway
Google's work shows that tuned or agentic Gemini systems can produce fitness insights that experts rate as not statistically different from human experts (PH-LLM). They can also answer numerical questions about wearable data correctly about 84% of the time if they write and run code instead of reasoning over numbers in text (PHIA). Asking the LLM to do the arithmetic directly does much worse (22–54%). The recorded failure modes are hallucinated data columns or metrics, misreading the data, and code errors. None of these systems has been tested for real-world behaviour or health outcomes.

### Cited Findings

**PH-LLM (Google) [PR]**
- Citation: Khasentino J, et al. (Google). "A personal health large language model for sleep and fitness coaching." *Nature Medicine* 2025;31:3394–3403. Published online 14 Aug 2025. doi:10.1038/s41591-025-03888-0. — [Nature Medicine](https://www.nature.com/articles/s41591-025-03888-0); preprint: Cosentino J, et al. "Towards a Personal Health Large Language Model," arXiv:2406.06474 (June 2024) — [arXiv](https://arxiv.org/abs/2406.06474)
- Method: Gemini fine-tuned on 857 expert-designed case studies from consenting US users, covering sleep and fitness.
- Results:
  - Fitness: Gemini Ultra 1.0 and PH-LLM were not statistically different from human experts.
  - Sleep: experts remained better, although fine-tuning improved use of domain knowledge and personalisation.
  - Multiple-choice exams: 79% on sleep and 88% on fitness, against 76% and 71% for sampled experts.
- Caveat: exam scores are not coaching quality. — [arXiv](https://arxiv.org/abs/2406.06474); [ResearchGate record](https://www.researchgate.net/publication/394487880_A_personal_health_large_language_model_for_sleep_and_fitness_coaching)

**Personal Health Insights Agent, PHIA (Google) [PR]**
- Citation: Merrill MA, Paruchuri A, Rezaei N, et al. "Transforming wearable data into personal health insights using large language model agents." *Nature Communications* 2026;17:1143. doi:10.1038/s41467-025-67922-y. Preprint: arXiv:2406.06464. — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC12855967)
- Method: Gemini 1.0 Ultra with ReAct-style planning, code execution and web search.
- Objective questions (4,000 numerical, scored by exact match):
  - PHIA 84%
  - code-generation baseline 74%
  - GPT-4 chain-of-thought 53.6%
  - numerical reasoning in text 22%
  - PH-LLM answered none.
- Open-ended questions (172; rated by 12 annotators over more than 600 hours):
  - Overall reasoning score: 68 for PHIA vs 52 for the code-generation baseline.
  - 83% of PHIA answers were rated "Fair" or better.
  - Personalisation was close to the baseline.
  - More than 99% of answers were rated harmless.
- Errors:
  - Code-error rate: 0.192 for PHIA vs 0.395 for the baseline. PHIA recovered from 11.4% of fatal code errors.
  - Coded error categories: hallucination, general code errors, misinterpretation of data, pandas errors.
  - Annotators saw models refer to data columns or metrics that did not exist.
- Limitations:
  - The data was synthetic.
  - Medical experts did not verify the health suggestions.
  - There was no real-world deployment or outcome study.
  - Only one base model was tested.

**Personal Health Agent, PHA (Google Research/DeepMind) [Preprint on arXiv; reported as later published in Nature]**
- Citation: "The Anatomy of a Personal Health Agent," arXiv:2508.20148 (Aug 2025).
- Design: an orchestrator coordinating a data-science agent, a domain-expert agent and a health-coach agent.
- Evaluation:
  - 10 benchmark tasks and more than 1,100 hours of human evaluation; a co-author cites more than 1,350 hours. Sources disagree on the total.
  - Data from about 1,200 consenting users: Fitbit data, questionnaires and blood tests.
- Results:
  - The coach agent was rated significantly better than the baseline on coaching principles, recommendation quality and credibility.
  - A co-author reports that experts preferred the multi-agent outputs about 5× over the earlier single-agent system (LinkedIn claim, not verified in the paper).
  - — [arXiv](https://arxiv.org/abs/2508.20148); [Google Research blog](https://research.google/blog/the-anatomy-of-a-personal-health-agent/)

**GPTCoach**
- Lets the LLM query wearable data through tools rather than pasting raw data into the prompt. Lab participants (n=16) judged its use of their data personalised. — [Stanford HCI](https://hci.stanford.edu/publications/paper.php?id=519)

### Inferences
- For a weekly training review, compute the numbers (volume per muscle, e1RM trends, PR detection, missed sessions) in deterministic app code or a tool. Pass the results to Claude rather than asking it to do arithmetic on raw set logs. This is the main lesson from PHIA (84% with code vs 22% for in-text reasoning).
- Ground every claim in the summary in fields that actually exist. The hallucinated-metric failure mode suggests validating that any number the model cites matches the supplied data.

### Gaps
- No published evaluation was found of an LLM interpreting **resistance-training logs** (sets × reps × load) as opposed to wearable sleep and step data.
- No Apple ML Research paper was found on LLM coaching from training data within this budget. Apple's wearable foundation-model work is not an LLM coach and was not reviewed.
- PH-LLM's fitness-specific error types (e.g., training-load misjudgements) were not extractable: the Nature page was paywalled, and the arXiv abstract gives no breakdown.

## Q4. Safety: contraindications, injuries, beginners, over-prescription; studied mitigations

### Takeaway
The safety weaknesses reported most often are leaving things out rather than dangerous advice: no pre-participation screening or medical clearance, missing contraindications and monitoring, and missing technique guidance. Safety boilerplate is common but not specific to the case. Experts disagree with LLMs most on moderate- and high-intensity prescriptions. Mitigations tested so far are richer structured input, expert review (human in the loop), and knowledge-grounded systems. Rule checks and structured output for exercise plans have barely been studied directly.

### Cited Findings

**Safety weaknesses reported**
- Zaleski 2024: 53% of ChatGPT's inaccuracies (8/15) were failures to mention the need for medical clearance before starting. Qualitative themes included liability and safety concerns. — [JMIR Med Educ](https://mededu.jmir.org/2024/1/e51308)
- Havers 2025: health screening, exercise technique, and testing and monitoring scored poorly or were absent. Equipment and exercise choices needed checking for feasibility. — [Termedia](https://www.termedia.pl/Reproducibility-and-quality-of-hypertrophy-related-training-plans-generated-by-GPT-4-and-Google-Gemini-as-evaluated-by-coaching-experts,78,55336,1,1.html)
- Wu 2026 review:
  - Safety language was often present but not specific to the case (Lee; Rocha-Silva).
  - A ChatGPT answer about seizure triggers in epilepsy was "potentially misleading".
  - In one discharge-education study (Doubao), resistance exercise was questionable for an older patient.
  - Agreement with experts on intensity and safety decisions was low in angina.
  - Implementation studies rarely report adverse events. Dong 2026 reported 3 minor ones; Negra 2026 reported no injuries. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- Lee 2026: safety-language scores were at the ceiling (3.93–3.99/4) for GPT-4.1, Claude Sonnet 4.6 and Gemini 2.5 Flash. Including caveats therefore does not separate the models and says nothing about whether the prescription itself is safe. — [arXiv](https://arxiv.org/abs/2604.19598)
- Puce 2026: coaches were most concerned about moderate- and high-intensity prescriptions. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

**Mitigations studied**
- **Richer, structured input:** improved safety advice and personalisation (Z. Yang 2026, Havers 2025, Düking 2024). However, Choi 2026 found further prompt structuring stopped producing gains. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- **Knowledge-grounded domain system:**
  - He et al. 2026, *Scientific Reports* [Via review]. Five certified trainers rated 100 plans.
  - Safety ratings: 4.8/5 for a knowledge-grounded training-plan system vs 3.1/5 for general LLaMA-2.
  - The review cautions that this is content evaluation only, of a custom system, and has not been independently validated on new cases. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- **Human in the loop:** in every implementation study with positive results, AI plans were reviewed by experts or teachers first (Tuncal 2026: two PhD scientists; Dong 2026: all plans passed teacher review). — [Europe PMC](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=EXT_ID:43155981%20AND%20SRC:MED&resultType=core&format=json); [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)
- **Tool use and code execution:** PHIA's agentic design reduced hallucinations, data misinterpretation and code errors compared with a code-only baseline. It also avoided diagnosis-type questions. — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC12855967)
- **Multi-agent specialisation:** Google's PHA splits data analysis, domain expertise and coaching across separate agents, and experts preferred its outputs. — [Google Research](https://research.google/blog/the-anatomy-of-a-personal-health-agent/)
- **Research the review calls for:** prespecified thresholds for acceptable variation in exercise selection, intensity, volume and progression; defined protocols for scheduled reassessment, triggered review and dose adjustment; and reporting of adverse events. — [JSSM](https://www.jssm.org/jssm-25-1078.xml-Fulltext)

### Inferences
- For Wellstead's Claude features, the literature supports these guardrails:
  - Constrained structured output with required dose fields.
  - Deterministic bounds checks, such as a cap on week-to-week volume or load increases, a sets-per-muscle ceiling and a mandatory deload cadence.
  - A screening step (PAR-Q-style) before the first plan for beginners or users who report conditions.
  - Proposals presented as changes the user accepts rather than applied automatically.

  These are inferences from the reported gaps, not mitigations any study has tested on a strength app.
- "Over-prescription" is not well quantified in the literature. The reported errors are mostly omissions and poor tailoring rather than clearly excessive loads. One exception is a GPT-4 advanced plan reaching 90–95% 1RM (Washif), which the authors judged appropriate for advanced lifters but which would be unsafe if the model misjudged a user's experience.

### Gaps
- No study was found that measured injury rates from LLM-written resistance programs in adults.
- No study evaluates rule-based validators or JSON-schema-constrained output for exercise prescriptions specifically.
- Beginner-specific safety (technique, initial load selection) is noted as weak but not measured separately.
- The Bloom primary paper, the medRxiv survey full text and several 2026 primary studies could not be fetched. Their details rely on secondary sources as marked.
