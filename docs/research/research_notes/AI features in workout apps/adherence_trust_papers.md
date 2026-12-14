# Adherence, personalisation, JITAIs and trust in fitness/mHealth recommendation systems

Scope: what keeps people training with an app and what makes them accept its recommendations. Context: a strength-training logger with inline one-line suggestions ("Try 62.5 kg × 8 · Ease back") and AI proposals the user reviews and applies with one tap.

Evidence-strength legend used below: **[MA]** meta-analysis, **[RCT]** randomised trial, **[MRT]** micro-randomised trial, **[Lab]** lab/online experiment, **[Rev]** narrative/scoping review, **[Weak]** small, low-quality, pre-post or not peer-reviewed. Items marked *(background, not re-fetched)* are well-known papers I cite from prior knowledge. Their DOIs are given, but I did not open them in this session.

---

## 1. JITAIs for physical activity: timing, frequency, fatigue, what prompts worked

### Takeaway
Well-timed, context-specific prompts produce real but **small, short-lived** effects. In HeartSteps the effect of a walking suggestion was large on day 1 and gone by about day 28 (habituation). Engagement nudges work best at receptive moments. Learning *when* a user is receptive raises response by about a third. Pooled JITAI effects look medium-sized, but the evidence comes mostly from weak pre-post designs.

### Cited Findings
- **HeartSteps MRT** (Klasnja et al., *Ann Behav Med* 2019;53(6):573–582, DOI 10.1093/abm/kay067) **[MRT]**. 44 sedentary adults (37 analysed) over 6 weeks. Five decision points a day (morning commute, lunch, mid-afternoon, evening commute, after dinner), each randomised to no suggestion (p=0.4), a walking suggestion (0.3) or an antisedentary suggestion (0.3), only when the user was "available". Outcome: steps in the 30 min after each decision point — [PMC6401341](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341)
  - Any suggestion vs none, averaged over the study: +14% steps (about 35 steps), p=.06, not significant — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341); [PubMed](https://pubmed.ncbi.nlm.nih.gov/30192907/)
  - Day 1: +66% (about 167 steps, p<.01). The effect fell about 2% per day and was undetectable by day 28 — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341)
  - Walking suggestions: +24% averaged (about 59 steps, p=.02). Day 1: +107% (about 271 steps). Fell about 3% per day and was undetectable by day 29. Antisedentary ("stand up and stretch") suggestions had no detectable effect — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341)
  - Exit interviews: walking suggestions felt repetitive and boring after about 2–4 weeks. Users valued suggestions that were **situationally appropriate and specific**, because these were easier to act on — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341)
- **Bidargaddi et al., "To Prompt or Not to Prompt?"** (*JMIR mHealth uHealth* 2018;6(11):e10123, DOI 10.2196/10123) **[MRT]**. 1,255 users of a workplace well-being app over 89 days. Each day, available users were randomised with equal probability to get or not get a tailored push notification at one of six times. Outcome: whether they self-monitored in the next 24 h — [JMIR](https://mhealth.jmir.org/2018/11/e10123/)
  - A notification raised engagement by 3.9% (RR 1.039, 95% CI 1.01–1.08). That is small.
  - The largest effect was at 12:30 pm on weekends: +11.8% (90% CI 1.02–1.13). The weekend vs weekday difference was not significant (P=.18). The effect weakened over the study, but the decline was not significant — [JMIR](https://mhealth.jmir.org/2018/11/e10123/); [PMC6293241](https://pmc.ncbi.nlm.nih.gov/articles/PMC6293241)
- **Receptivity detection** (Mishra, Künzler, Kramer, Fleisch, Kowatsch, Kotz, *Proc. ACM IMWUT* 2021;5(2):74, Distinguished Paper) **[RCT-like field study]**. ML models in "Ally", a chatbot physical-activity coach, with 83 participants over 3 weeks. Machine-learned send times improved receptivity by up to 36% (40% in the arXiv v1 abstract) compared with random send times. Receptivity to the adaptive model rose over the study — [arXiv 2011.08302](https://arxiv.org/abs/2011.08302); [PMC8680205](https://pmc.ncbi.nlm.nih.gov/articles/PMC8680205); [project page](https://www.cs.dartmouth.edu/dfk/research/mishra-receptivity/index.html)
- **JITAI meta-analysis** (*Digital Health* 2023, "Using a complexity science approach to evaluate the effectiveness of just-in-time adaptive interventions") **[MA, weak base]**. Pooled g=0.77 (95% CI 0.32–1.22) on objective healthy-behaviour change, from 21 effect sizes and 592 participants. All included studies were pre-post designs. Theoretical foundation did not moderate the effect — [NAU record](https://experts.nau.edu/en/publications/using-a-complexity-science-approach-to-evaluate-the-effectiveness/); [UvA record](https://dare.uva.nl/id/4c8814cc-b448-46e0-87b1-30ef52385731)
- **Hardeman et al. 2019**, systematic review of JITAIs for physical activity (*IJBNPA* 16:31, DOI 10.1186/s12966-019-0792-7) **[Rev]**. Of the JITAIs reviewed, 5 targeted both physical activity and sedentary behaviour, 5 sedentary behaviour only and 4 physical activity only. Reductions in sitting time held up to 6 months, but only in studies with shorter follow-up — [IJBNPA](https://link.springer.com/article/10.1186/S12966-019-0792-7)
- **DIAMANTE RCT** (Aguilera et al., *JMIR* 2024;26:e60834, DOI 10.2196/60834) **[RCT]**. 24 weeks, 3 arms, 168 analysed adults with diabetes and depression symptoms. Arms: RL-selected (adaptive) text messages, randomly selected messages, and control. Reported step change: adaptive +19% post-intervention, random +1.6%, control +3.9% (the paper also describes the latter two as decreasing rates of change). The effect differed between clinic-recruited and web-recruited samples — [JMIR](https://www.jmir.org/2024/1/e60834); [PMC11496924](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11496924/). The secondary search summary reported the per-day figures inconsistently, so check the paper before quoting exact numbers.
- *(background, not re-fetched)* The design framework for JITAIs is Nahum-Shani et al., "Just-in-Time Adaptive Interventions (JITAIs) in Mobile Health: Key Components and Design Principles for Ongoing Health Behavior Support," *Ann Behav Med* 2018;52(6):446–462, DOI [10.1007/s12160-016-9830-8](https://doi.org/10.1007/s12160-016-9830-8). Its components are decision points, tailoring variables, intervention options and decision rules. It names "states of vulnerability/opportunity" and "receptivity" as the conditions under which to intervene.

### Inferences
- For a lifting app, the natural decision points are **in-session**: opening a planned workout, between sets, and finishing an exercise. The user is already receptive there and the suggestion is directly actionable, which is the property HeartSteps users valued. Out-of-app pushes are the weak, decaying channel. Evidence suggests effects of a few percent that fade within weeks.
- Novelty decays fast (about 2–3% a day in HeartSteps). Suggestions should vary in content and appear **only when they carry new information** (a stall, a PR opportunity, a deload signal), not on every set. Rarity preserves salience.
- Generic "move more" content (the antisedentary prompts) did nothing. Specific, concrete prompts ("walk to X", or for a lifting app "62.5 kg × 8") are the kind that worked.
- Learning send times per user (Mishra) and choosing message content by RL (DIAMANTE) both beat random. This supports personalising *when* and *which*, even with simple bandit-style rules.

### Gaps
- I found no pooled JITAI effect size for **physical activity only** from controlled trials. The g=0.77 figure covers several behaviours and comes from pre-post designs.
- HeartSteps V2/V3 (the 2019–2023 RL-based HeartSteps trial with a dosage/burden term in the reward) outcomes were not retrieved this session.
- I found no MRT on in-workout prompts or on strength training specifically.
- I found no direct quantitative study of "notification fatigue" thresholds (for example, the optimal number of prompts per day). HeartSteps capped at 5 decision points and randomised p=0.6 of sending, which is the closest proxy.

---

## 2. Adherence and dropout in exercise/strength apps; BCTs associated with adherence

### Takeaway
Most health-app users disengage within weeks to months. A pooled 43% drop out even *inside* trials, and about 71% disengage within 90 days in the wild. Apps and trackers raise physical activity by a small-to-moderate amount (SMD about 0.35, about 1,850 steps/day). **Self-monitoring and goal setting** are the techniques most consistently tied to success, and adding both gives little beyond either one. Personalisation and messaging moderate effects upward. Evidence for **strength-training** apps specifically is thin but positive.

### Cited Findings
- **Dropout:** Meyerowitz-Katz et al., *JMIR* 2020;22(9):e20283, DOI 10.2196/20283 **[MA]**. 17 studies (from 833 screened) of app-based chronic-disease interventions. Pooled dropout 43% (95% CI 29–57): 49% in observational studies, 40% in RCTs — [JMIR PDF](https://www.jmir.org/2020/9/e20283/PDF); [PMC7556375](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7556375/)
- **Real-world disengagement:** About 71% of app users are estimated to disengage within 90 days. In the MyHeart Counts study, mean engagement with the app was 4.1 days. Features that appear to help retention are feedback, appropriate reminders, and in-app support from peers or coaches, but their effect sizes are "not yet well defined" (Amagai et al., *JMIR* 2022) **[Rev]** — [PMC9092233](https://pmc.ncbi.nlm.nih.gov/articles/PMC9092233)
- **Abandonment by domain:** In a 2024 scoping review, physical-activity and mental-health apps showed *longer* usage durations than alcohol and smoking apps **[Rev]** — [PMC11694054](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11694054/)
- **Apps/trackers efficacy:** Laranjo et al., *BJSM* 2021;55(8):422–432, DOI 10.1136/bjsports-2020-102892 **[MA of RCTs]**. 35 studies, 28 meta-analysed, n=7,454, healthy adults aged 18–65. Pooled SDM 0.350 (95% CI 0.236–0.465, I²=69%), which the authors convert to about +1,850 steps/day (95% CI 1,247–2,457). **Text messaging and personalisation** were significantly more effective in subgroup analyses and meta-regression. Trials ran 2–40 weeks (mean about 13), and the authors call for longer studies on engagement — [BJSM](https://bjsm.bmj.com/content/55/8/422.full); [BJSM blog](https://blogs.bmj.com/bjsm/2021/01/26/do-smartphone-applications-and-activity-trackers-increase-physical-activity-in-adults/)
- **BCT moderators:** Eckerstorfer et al., "Key Elements of mHealth Interventions to Successfully Increase Physical Activity: Meta-Regression," *JMIR mHealth uHealth* 2018;6(11):e10076 **[MA]**. 50 studies. Overall g=0.29 (0.22 after publication-bias correction). Interventions with neither behavioural goals nor self-monitoring: g≈0.01. Either technique added Δg≈0.31. Both together (Δg≈0.36) gave no meaningful extra benefit — [JMIR](https://mhealth.jmir.org/2018/11/e10076/); [PMC6256104](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6256104/)
- **Motivation:** Interventions were more likely to change motivation when they included behavioural goal setting, self-monitoring of behaviour, or behavioural practice/rehearsal (*Health Psychol Rev* 2018 meta-analysis) **[MA]** — [PubMed 29385950](https://pubmed.ncbi.nlm.nih.gov/29385950/)
- **Weight-management apps:** reminders, self-reporting and a health coach were associated with greater effectiveness (2023 *Int J Nurs Stud* meta-analysis, per search summary) **[MA]** — [PubMed 36379104](https://pubmed.ncbi.nlm.nih.gov/36379104/). Outcome is weight, not exercise adherence.
- **Strength training specifically:**
  - Effects of mHealth interventions to prescribe resistance training, *IJBNPA* 2025, DOI 10.1186/s12966-025-01868-8 **[MA of 32 RCTs]**. Small, significant improvement in neuromuscular fitness vs no intervention/usual care, for lower-body but not upper-body measures. Most populations were clinical. **Only 2 trials measured RT participation/adherence**, too few to pool — [PMC12836956](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12836956/)
  - A 2023 review of digital interventions found a small strength effect in asymptomatic adults (SMD 0.38), and most studies did not follow strength-training guidelines **[MA]** — [PubMed 37452683](https://pubmed.ncbi.nlm.nih.gov/37452683/)
  - **[Weak]** A small 3-arm RCT (Gavanda et al., *J Strength Cond Res* 2025, as reported by search) compared 10 weeks of supervised, app-guided and PDF-only training. Adherence (≥85% sessions) was about 88% supervised, about 81% app and about 52% PDF, with arms of about 15–17 people. I did not retrieve a URL for the primary paper, so verify it before citing.

### Inferences
- A logging app already delivers the two highest-yield BCTs: self-monitoring (the log) and goal setting (templates and targets). AI suggestions should **strengthen the feedback loop** on those ("you beat last week", "stalled 3 sessions, ease back") rather than add new feature surfaces.
- Since goals and self-monitoring are not additive, extra AI "goal" features will probably add little. Value is more likely in **tailored feedback and progression prescription**, which is what the Laranjo personalisation moderator points at.
- The RT app vs PDF adherence gap (weak evidence) suggests that structured, app-guided progression itself supports adherence.

### Gaps
- I found no published retention curve (day-1/7/30/90) specific to **strength-training logging apps**. Industry benchmarks exist but were not sourced here.
- I found no meta-analysis isolating BCTs for resistance-training adherence. The 2025 IJBNPA review explicitly could not pool adherence.
- Mönninghoff et al. 2021 (*JMIR*, long-term effectiveness of mHealth PA interventions) was not retrieved. It probably holds the best long-term (>6 months) decay estimate.

---

## 3. Personalisation/tailoring: does algorithmic or AI tailoring beat generic plans?

### Takeaway
Yes, moderately. Personalised mobile interventions show SMD about 0.66 on lifestyle outcomes. Personalisation driven by **system-captured data** (sensors, logs) beats personalisation driven by questionnaires, which is the strongest design-relevant moderator. Personalisation was also a significant moderator in the apps/trackers meta-analysis. RL-personalised messaging beat random messaging in an RCT. Most interventions personalise *content* only, and the field is still described as "in its infancy".

### Cited Findings
- Tong et al., "Personalized mobile technologies for lifestyle behavior change: A systematic review, meta-analysis, and meta-regression," *Prev Med* 2021 **[MA of RCTs]**. 39 articles, 31 interventions, n=77,243 (64% women). Moderate pooled effect on lifestyle behaviour, SDM 0.663 (95% CI 0.228–1.10). Personalisation using **system-captured data** was more effective than personalisation using user-reported data (SDM 1.48, 95% CI 0.76–2.19, in the meta-regression model). Almost all interventions personalised **content** and rarely other features (timing, interface). The authors call the evidence preliminary — [PubMed 33774008](https://pubmed.ncbi.nlm.nih.gov/33774008/)
- Laranjo et al. 2021: personalisation was a significant positive moderator of app/tracker effects on physical activity — [BJSM](https://bjsm.bmj.com/content/55/8/422.full)
- DIAMANTE 2024: RL-selected messages raised steps by about 19% vs +1.6% (random) and +3.9% (control) **[RCT]**. This means that the *same message pool* chosen adaptively outperformed random choice — [JMIR](https://www.jmir.org/2024/1/e60834)
- Mishra et al. 2021: a personalised receptivity model raised response to prompts by up to 36% vs random timing — [arXiv](https://arxiv.org/abs/2011.08302)

### Inferences
- The app's main data asset is the **workout log**, which is system-captured, objective and longitudinal. That is the source class that performed best in Tong et al. Suggestions derived from logged performance (e1RM trend, rep drop-off, days since last session) are better grounded than ones from onboarding questionnaires.
- The weight × reps suggestion already personalises content. The under-explored levers in the literature are **timing** (when a proposal appears) and **dose** (how often). Both are cheap for an on-device rules engine.
- An LLM is not needed to get the personalisation benefit. The personalisation in these trials was rules or bandits over objective data.

### Gaps
- I found no RCT comparing **AI/LLM-generated training plans vs generic templates** on strength outcomes or adherence.
- I found no evidence on personalising *progression* (load prescription) by algorithm vs fixed linear progression in app users.

---

## 4. Trust and explainability; user control; automation bias and algorithm aversion; proposal-then-apply

### Takeaway
People will use an imperfect algorithm far more readily if they can **adjust its output even slightly**. That supports "propose, then let the user tweak or apply". Explanations reliably raise *perceived understanding* and often raise acceptance, but they work as a generic competence signal. They can raise **overreliance**, including on wrong advice. Designs that force deliberation reduce overreliance, but users dislike them. Evidence specific to fitness recommenders is sparse.

### Cited Findings
- **Control beats aversion:** Dietvorst, Simmons & Massey, "Overcoming Algorithm Aversion: People Will Use Imperfect Algorithms If They Can (Even Slightly) Modify Them," *Management Science* 2018;64(3):1155–1170, DOI 10.1287/mnsc.2016.2643 **[Lab, multiple experiments]**. Letting people modify an imperfect algorithm's forecast increased its use. This held even when allowed adjustments were severely restricted, and participants were **insensitive to the size** of the allowed adjustment (10 vs 5 vs 2 units). Those who could modify felt more satisfied, believed the algorithm was better, and performed better than those relying on themselves — [Wharton PDF](https://marketing.wharton.upenn.edu/wp-content/uploads/2020/07/Dietvorst-Overcoming-Algorithm-Aversion.pdf); [INFORMS](https://pubsonline.informs.org/doi/fpi/10.1287/mnsc.2016.2643); [RePEc](https://ideas.repec.org/a/inm/ormnsc/v64y2018i3p1155-1170.html)
- *(background, not re-fetched)* Dietvorst, Simmons & Massey, "Algorithm aversion: People erroneously avoid algorithms after seeing them err," *J Exp Psychol Gen* 2015;144(1):114–126, DOI [10.1037/xge0000033](https://doi.org/10.1037/xge0000033). Seeing an algorithm make a mistake reduced reliance on it more than seeing a human make the same mistake.
- **Explanations → overreliance:** Bansal et al. (CHI 2021) found that explanations are read as a general signal of AI competence and, by their mere presence, can increase trust in and overreliance on the AI, including when it is wrong (as summarised in Vasconcelos et al. 2023) **[Lab]** — [arXiv 2212.06823](https://ar5iv.labs.arxiv.org/html/2212.06823)
- **Cognitive forcing:** Buçinca, Malaya & Gajos, "To Trust or to Think," *Proc. ACM HCI (CSCW)* 2021 **[Lab]**. Forcing users to engage before seeing or accepting AI advice significantly reduced overreliance compared with simple explainable-AI designs. However, users gave the least favourable ratings to the designs that reduced overreliance most, the designs did not eliminate it, and people high in need-for-cognition benefited most — [arXiv 2102.09692](https://arxiv.org/abs/2102.09692v1); [Gajos lab](https://www.eecs.harvard.edu/~kgajos/papers/2021/bucinca2021trust.shtml)
- **Counterpoint:** Vasconcelos et al. (CSCW 2023, "Explanations Can Reduce Overreliance on AI Systems During Decision-Making") found that explanations *do* reduce overreliance when checking the explanation costs less effort than doing the task alone **[Lab]** — [arXiv 2212.06823](https://arxiv.org/pdf/2212.06823)
- **XAI user-study meta-analysis:** across 97 XAI user studies, explanations generally improve subjective understanding, but effects on trust and usability are inconsistent **[MA, preprint]** — [arXiv 2509.18980](https://arxiv.org/html/2509.18980v1)
- **Placebic explanations:** Eiband et al., CHI EA 2019 (N=30, nutrition recommender), compared no explanation, a placebic explanation (content-free "because…") and a real explanation, to test whether placebic ones build trust like real ones **[Weak, small lab]** — [LMU PDF](https://www.mmi.ifi.lmu.de/pubdb/publications/pub/eiband2019chiea/eiband2019chiea.pdf). This is the source for the widely quoted finding that placebic explanations raise trust about as much as real ones. I did not fetch the result numbers this session.
- **Health explanation modality:** a chronic-pain recommendation study (n=262) found users higher in need-for-cognition trusted unimodal (text-only or visual-only) explanations more than hybrid ones **[Lab]** — [CEUR-WS Vol-3534](https://ceur-ws.org/Vol-3534/paper3.pdf)
- **Explanation aims framework:** Tintarev & Masthoff's seven aims (transparency, scrutability, trust, effectiveness, persuasiveness, efficiency, satisfaction) are the standard evaluation lens — [arXiv 2509.18980](https://arxiv.org/html/2509.18980v1)
- **Fitness recommender explanations:** a fitness plan recommender user study (Sun et al., N=341) is cited in related work — [arXiv 2501.12152](https://arxiv.org/pdf/2501.12152). A York University thesis compares fitness-plan recommenders with and without explainability and psychosocial framing — [YorkSpace](https://yorkspace.library.yorku.ca/bitstreams/e5964566-6b03-4df6-94de-750ff156980b/download). I did not retrieve their findings.
- *(background, not re-fetched)* Amershi et al., "Guidelines for Human-AI Interaction," CHI 2019, DOI [10.1145/3290605.3300233](https://doi.org/10.1145/3290605.3300233). 18 guidelines validated with 49 practitioners across 20 AI products. Relevant ones include "time services based on context", "make clear why the system did what it did", "support efficient dismissal", "support efficient correction", "remember recent interactions" and "learn from user behavior".

### Inferences
- **Proposal-then-apply with editable values** is the design the strongest evidence supports (Dietvorst 2018). Even a small nudge control (±2.5 kg, ±1 rep) before "Apply" should raise uptake and satisfaction more than a binary accept/reject. Allowing a *large* override range adds nothing beyond a small one.
- Algorithm aversion is triggered by **visible errors**. Prefer conservative, hedged suggestions, and let the system visibly learn from overrides (a rejected suggestion should not repeat). One bad, over-aggressive load jump may cost more trust than many good suggestions earn.
- A one-line reason ("Ease back", "Beat last week") is good for transparency and acceptance. Because explanations act as a competence signal and can drive overreliance, the reason must be **truthful and specific to the user's data** (for example, "reps fell 8 → 6 last session"), not generic. Safety-relevant suggestions (large load increases) need a guard, such as a cap on the increase or a confirmation, not just a reason string.
- Users dislike heavy friction (Buçinca). Keep one-tap apply for low-stakes suggestions, and reserve deliberation steps for high-stakes changes such as plan rewrites or deload weeks.

### Gaps
- I found no RCT in a fitness app that measures the effect of explanation vs no explanation on **acceptance rate or adherence**.
- I found no study directly testing a "review then apply" flow against auto-apply in health or fitness. The evidence is inferred from forecasting and decision-support lab studies.
- Longoni et al. 2019 (resistance to medical AI, *J Consumer Research*) and Logg et al. 2019 (algorithm appreciation) are relevant counterweights but were not retrieved.

---

## 5. Conversational agents vs non-conversational interfaces; novelty decay

### Takeaway
Chatbots do increase physical activity (daily steps SMD about 0.28, about +735 steps/day), but the trials are mostly low quality. That effect is no larger than non-conversational apps and trackers (SMD about 0.35). Early LLM-coach studies show **no short-term activity advantage** over scripted or non-LLM coaching. Long-term novelty decay of conversational agents is poorly measured.

### Cited Findings
- Singh et al., "Systematic review and meta-analysis of the effectiveness of chatbots on lifestyle behaviours," *npj Digit Med* 2023;6:118, DOI 10.1038/s41746-023-00856-1 **[MA, mostly low-quality trials]**. 19 trials, n=3,567. 79% targeted physical activity, and 74% were rated low quality. Chatbots significantly increased total physical activity, MVPA and daily steps (SMD 0.28, 95% CI 0.17–0.39, about +735 steps/day). Both chatbot-only and multicomponent interventions were effective — [Nature](https://www.nature.com/articles/s41746-023-00856-1.pdf)
- **Comparison:** apps and trackers without chat, SDM 0.35 (about +1,850 steps/day) (Laranjo 2021) — [BJSM](https://bjsm.bmj.com/content/55/8/422.full). These are separate meta-analyses with different populations and outcomes, not a head-to-head comparison.
- **LLM coach vs non-LLM (2025 preprint, "Bloom/Beebo")** **[Weak, preprint]**. Both conditions significantly increased physical activity and doubled the share meeting weekly guidelines. Descriptively there was **no advantage for the LLM condition** in short-term activity. The authors suggest LLMs may shift mindsets that come before longer-term change — [arXiv 2510.05449](https://arxiv.org/html/2510.05449v2)
- **AI peers vs human peers (6-month RCT, N=280, preprint)** **[RCT, preprint]**. Arms: human dyads, LLM-driven simulated exercise peers with human-like or cyborg avatars, and a no-peer control. The "partnership paradox": human peers gave a stronger sense of social presence, while AI peers were more reliable at forming a task-focused working alliance. The question of sustaining motivation "beyond the initial novelty effect" is framed explicitly. I did not retrieve the retention curves — [arXiv 2602.01918](https://arxiv.org/abs/2602.01918)
- The receptivity work (Mishra 2021) was carried out *inside* a chatbot coach (Ally). Timing, not chat itself, was the lever studied — [arXiv](https://arxiv.org/abs/2011.08302)

### Inferences
- For a logging app, a chat interface is unlikely to beat well-placed inline suggestions on adherence. Its main value may be for open-ended planning (the "AI proposal" flow), not for in-workout nudges. Inline, glanceable suggestions fit the in-set context better and avoid the engagement tax of conversation.
- The habituation seen in HeartSteps probably applies to chat coaches too. Variety and relevance matter more than modality.

### Gaps
- I found no high-quality RCT that directly compares a conversational and a non-conversational interface delivering the *same* exercise recommendations.
- Novelty-decay curves for chat or LLM coaches over more than 3 months were not found in peer-reviewed form. The best candidates (arXiv 2602.01918, 2510.05449) are preprints.
- Bickmore's relational-agent long-term trials (for example, the older-adult walking studies) were not retrieved this session.
