(function(){const BANK=window.CCNA_QUESTIONS||[],SESSION_KEY="ccnaEnsaExamSession",HISTORY_KEY="ccnaEnsaScoreHistory",LEDGER_KEY="ccnaEnsaSessionLedgerV1",TRUSTED_KEY="ccnaEnsaAnsweredCoverageV1",byId=new Map(BANK.map(question=>[question.id,question]));function read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||JSON.stringify(fallback))}catch{return fallback}}function write(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}function clone(value){return JSON.parse(JSON.stringify(value))}function evaluate(item){const question=byId.get(item.id);if(!question||question.type==="study")return null;if(question.type==="matching"){const expected=question.matching?.correct||[],selected=expected.map((_,index)=>item.matchingAnswer?.[index]||"");return expected.length>0&&selected.every((value,index)=>value===expected[index])}const selected=(item.answer||[]).map(index=>item.optionOrder?.[index]).sort((a,b)=>a-b),expected=[...(question.correct||[])].sort((a,b)=>a-b);return selected.length===expected.length&&selected.every((value,index)=>value===expected[index])}function answered(item){const question=byId.get(item?.id);if(!question)return false;if(question.type==="matching"){const prompts=question.matching?.prompts||[];return prompts.length>0&&prompts.every((_,index)=>Boolean(item.matchingAnswer?.[index]))}if(question.type==="study")return Boolean((item.note||"").trim());return Array.isArray(item.answer)&&item.answer.length>0}function record(){const session=read(SESSION_KEY,null);if(!session?.createdAt||!Array.isArray(session.items))return;const ledger=read(LEDGER_KEY,{sessions:{}});ledger.sessions||={};const items=session.items.map(item=>({id:item.id,answer:clone(item.answer||[]),matchingAnswer:clone(item.matchingAnswer||{}),note:item.note||"",answered:answered(item),result:session.submitted&&answered(item)?evaluate(item):null}));ledger.sessions[session.createdAt]={createdAt:session.createdAt,submittedAt:session.submittedAt||null,mode:session.mode||"normal",submitted:Boolean(session.submitted),items};write(LEDGER_KEY,ledger)}function mastery(){const ledger=read(LEDGER_KEY,{sessions:{}}),trusted=read(TRUSTED_KEY,{sessions:{}}),viewed=new Set(Object.values(trusted.sessions||{}).flat()),rows=new Map(BANK.map(question=>[question.id,{correct:0,wrong:0}]));Object.values(ledger.sessions||{}).forEach(session=>{(session.items||[]).forEach(item=>{if(!rows.has(item.id)||!item.answered)return;viewed.add(item.id);if(item.result===true)rows.get(item.id).correct+=1;if(item.result===false)rows.get(item.id).wrong+=1})});read(HISTORY_KEY,[]).forEach(session=>(session.wrongIds||[]).forEach(id=>{viewed.add(id);if(rows.has(id)&&rows.get(id).wrong===0)rows.get(id).wrong=1}));const stats={unseen:0,pending:0,failed:0,success:0,mastered:0};BANK.forEach(question=>{const row=rows.get(question.id);if(!viewed.has(question.id))stats.unseen+=1;else if(row.correct>=2)stats.mastered+=1;else if(row.correct===1)stats.success+=1;else if(row.wrong>0)stats.failed+=1;else stats.pending+=1});return{stats,exactSessions:Object.keys(ledger.sessions||{}).length}}function renderHistory(){const page=document.querySelector("#homeStudyShell-history");if(!page)return;let panel=document.querySelector("#exactTrackingPanel");if(!panel){panel=document.createElement("section");panel.id="exactTrackingPanel";panel.className="exact-tracking-panel";page.prepend(panel)}const{stats,exactSessions}=mastery();panel.innerHTML=`<strong>Suivi precis actif</strong><span>${exactSessions} session${exactSessions>1?"s":""} journalisee${exactSessions>1?"s":""} - ${stats.unseen} question${stats.unseen>1?"s":""} encore jamais vue${stats.unseen>1?"s":""}</span>`}function renderBankSuccess() {
  const summary = document.querySelector("#bankSuccessSummary");
  if (!summary || !BANK.length) return;
  const { stats } = mastery();
  const passed = stats.success + stats.mastered;
  const rate = (passed / BANK.length).toLocaleString("fr-FR", {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const result = `${passed}/${BANK.length} questions réussies (${rate})`;
  if (summary.textContent !== result) summary.textContent = result;
  summary.hidden = false;
}

const oneDay = 24 * 60 * 60 * 1000;

function reviewGroups(now = Date.now()) {
  const confidence = read("ccnaEnsaAnswerConfidence", {}) || {};
  const hesitated = BANK.filter((q) => confidence[q.id]?.choice === "hesitated");
  const viewed = new Set(Object.values(read(TRUSTED_KEY, { sessions: {} }).sessions || {}).flat());
  const attempts = new Map();
  const sessions = Object.values(read(LEDGER_KEY, { sessions: {} }).sessions || {})
    .sort((a, b) => (a.submittedAt || a.createdAt) - (b.submittedAt || b.createdAt));
  for (const session of sessions) {
    const at = Number(session.submittedAt || session.createdAt);
    for (const item of session.items || []) {
      if (item.answered) viewed.add(item.id);
      if (typeof item.result !== "boolean") continue;
      const previous = attempts.get(item.id);
      const mark = confidence[item.id];
      const resetSession = mark?.resetSession || (mark?.choice === "hesitated" ? mark.session : 0);
      const countsForMastery = item.result && session.createdAt > (resetSession || 0);
      const masteryStreak = countsForMastery
        ? (previous?.masteryStreak || 0) + 1
        : 0;
      attempts.set(item.id, {
        passed: item.result || Boolean(previous?.passed),
        last: item.result,
        streak: item.result ? (previous?.streak || 0) + 1 : 0,
        at,
        masteryStreak,
      });
    }
  }
  const oldErrors = new Set(read(HISTORY_KEY, []).flatMap((session) => session.wrongIds || []));
  const passed = BANK.filter((q) => attempts.get(q.id)?.passed);
  const wrong = BANK.filter((q) => (attempts.get(q.id)?.last ?? !oldErrors.has(q.id)) === false);
  const unseen = BANK.filter((q) => !viewed.has(q.id) && !oldErrors.has(q.id) && !confidence[q.id]);
  const needsPractice = [...new Set([...wrong, ...hesitated])];
  const needsPracticeSet = new Set(needsPractice);
  const mastered = passed.filter((q) => !needsPracticeSet.has(q) && attempts.get(q.id).masteryStreak >= 3);
  const consolidating = passed.filter((q) => !needsPracticeSet.has(q) && attempts.get(q.id).masteryStreak < 3);
  const classified = new Set([...needsPractice, ...mastered, ...consolidating, ...unseen]);
  const pending = BANK.filter((q) => !classified.has(q));
  const due = passed.filter((q) => {
    if (confidence[q.id]?.choice === "hesitated") return false;
    const attempt = attempts.get(q.id);
    const days = [1, 3, 7][Math.min(2, attempt.streak - 1)];
    return attempt.last && now >= attempt.at + days * oneDay;
  });
  const dueHesitations = hesitated.filter((q) => confidence[q.id].due <= now);
  const fresh = unseen.filter((q) => confidence[q.id]?.choice !== "hesitated");
  const daily = [...new Set([...wrong, ...dueHesitations, ...due, ...fresh])]
    .filter((q) => q.type !== "study").slice(0, 10);
  return { passed, wrong, unseen, daily, hesitated, needsPractice, mastered, consolidating, pending };
}

function startBankReview(questions) {
  if (!questions.length) return;
  const session = read(SESSION_KEY, null);
  if (session?.items?.length && !session.submitted
      && !confirm("Remplacer la session en cours par cette révision ?")) return;
  window.createSession(questions.map((q) => q.id), "targeted");
  window.renderExam();
}

function themeProgress(groups) {
  const passed = new Set(groups.passed.map((q) => q.id));
  const wrong = new Set(groups.wrong.map((q) => q.id));
  const themes = new Map();
  for (const question of BANK) {
    const theme = question.theme || "Concepts réseau";
    if (!themes.has(theme)) themes.set(theme, { theme, total: 0, passed: 0, wrong: [] });
    const row = themes.get(theme);
    row.total += 1;
    if (passed.has(question.id)) row.passed += 1;
    if (wrong.has(question.id)) row.wrong.push(question);
  }
  return [...themes.values()].sort((a, b) => a.theme.localeCompare(b.theme, "fr"));
}

function masteryGoal(mastered, total) {
  const target = Math.ceil(total * 85 / 100);
  const remaining = Math.max(0, target - mastered);
  const percent = (total ? mastered / total : 0).toLocaleString("fr-FR", {
    style: "percent", maximumFractionDigits: 1,
  });
  return { target, remaining, percent };
}

function bindBankReview() {
  const summary = document.querySelector("#bankSuccessSummary");
  const daily = document.querySelector("#dailyReviewBtn");
  const hesitation = document.querySelector("#hesitationReviewBtn");
  const details = document.querySelector("#bankReviewDetails");
  const list = document.querySelector("#bankReviewList");
  const empty = document.querySelector("#bankReviewEmpty");
  const launch = document.querySelector("#filteredReviewBtn");
  const copy = document.querySelector("#copyBankErrors");
  const themeList = document.querySelector("#bankThemeProgress");
  const filters = [...document.querySelectorAll("[data-review-filter]")];
  const levels = [...document.querySelectorAll("[data-mastery-filter]")];
  const masteryTotal = document.querySelector("#masteryTotal");
  const masteryPercent = document.querySelector("#masteryPercent");
  const masteryProgress = document.querySelector("#masteryProgress");
  const goalStatus = document.querySelector("#masteryGoalStatus");
  if (!summary || !daily) return;

  let filter = "passed";
  let displayedIds = "";
  let displayedThemes = "";
  function updateReview() {
    const groups = reviewGroups();
    const mastered = groups.mastered.length;
    const goal = masteryGoal(mastered, BANK.length);
    if (masteryTotal) masteryTotal.textContent = `${mastered}/${BANK.length} questions maîtrisées`;
    if (masteryPercent) masteryPercent.textContent = goal.percent;
    if (masteryProgress) {
      masteryProgress.max = BANK.length || 1;
      masteryProgress.value = mastered;
    }
    if (goalStatus) {
      goalStatus.textContent = goal.remaining
        ? `${goal.remaining} question${goal.remaining > 1 ? "s" : ""} à maîtriser pour atteindre ${goal.target}/${BANK.length}.`
        : "Objectif de 85 % atteint.";
    }
    for (const button of levels) {
      button.querySelector("strong").textContent = groups[button.dataset.masteryFilter].length;
    }
    daily.hidden = false;
    daily.disabled = !groups.daily.length;
    daily.textContent = groups.daily.length
      ? `À revoir aujourd’hui (${groups.daily.length})`
      : "À jour";
    if (hesitation) {
      hesitation.disabled = !groups.hesitated.length;
      hesitation.textContent = `Refaire mes hésitations (${groups.hesitated.length})`;
    }
    if (details.hidden) return;
    const themes = themeProgress(groups);
    const themeKey = JSON.stringify(themes.map((row) => [row.passed, row.wrong.map((q) => q.id)]));
    if (themeList && displayedThemes !== themeKey) {
      displayedThemes = themeKey;
      themeList.replaceChildren(...themes.map((row) => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        const percent = (row.passed / row.total).toLocaleString("fr-FR", {
          style: "percent", maximumFractionDigits: 1,
        });
        label.textContent = `${row.theme} · ${row.passed}/${row.total} (${percent})`;
        const button = document.createElement("button");
        button.type = "button";
        button.disabled = !row.wrong.length;
        button.textContent = row.wrong.length ? `Réviser mes erreurs (${row.wrong.length})` : "Aucune erreur";
        button.setAttribute("aria-label", `Réviser mes erreurs en ${row.theme}`);
        button.addEventListener("click", () => startBankReview(row.wrong.slice(0, 20)));
        item.append(label, button);
        return item;
      }));
    }
    const matches = groups[filter];
    const key = `${filter}:${matches.map((q) => q.id).join(",")}`;
    if (key === displayedIds) return;
    displayedIds = key;
    if (copy) {
      copy.hidden = filter !== "wrong" || !matches.length;
      copy.querySelector("textarea").hidden = true;
      copy.querySelector("[role='status']").textContent = "";
    }
    launch.disabled = !matches.length;
    launch.textContent = `Réviser la sélection (${Math.min(20, matches.length)})`;
    empty.hidden = Boolean(matches.length);
    list.replaceChildren(...matches.map((q) => {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = `#${q.sourceNumber} · ${q.theme} · ${q.question}`;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Réviser";
      button.setAttribute("aria-label", `Réviser la question ${q.sourceNumber}, ${q.theme}`);
      button.addEventListener("click", () => startBankReview([q]));
      row.append(label, button);
      return row;
    }));
  }

  summary.addEventListener("click", () => {
    details.hidden = !details.hidden;
    summary.setAttribute("aria-expanded", String(!details.hidden));
    updateReview();
  });
  daily.addEventListener("click", () => startBankReview(reviewGroups().daily));
  hesitation?.addEventListener("click", () => startBankReview(reviewGroups().hesitated.slice(0, 20)));
  launch.addEventListener("click", () => startBankReview(reviewGroups()[filter].slice(0, 20)));
  copy?.querySelector("button").addEventListener("click", () => {
    copyErrorNotes(copy, reviewGroups().wrong.map((question) => ({ question })));
  });
  const setFilter = (value) => {
    filter = value;
    filters.forEach((candidate) => candidate.setAttribute("aria-pressed", String(candidate.dataset.reviewFilter === filter)));
    updateReview();
  };
  filters.forEach((button) => button.addEventListener("click", () => setFilter(button.dataset.reviewFilter)));
  levels.forEach((button) => button.addEventListener("click", () => {
    details.hidden = false;
    summary.setAttribute("aria-expanded", "true");
    setFilter(button.dataset.masteryFilter);
    const selected = filters.find((candidate) => candidate.dataset.reviewFilter === filter);
    selected?.focus();
    selected?.scrollIntoView({ block: "nearest" });
  }));
  updateReview();
  setInterval(() => {
    if (!document.querySelector("#startScreen")?.classList.contains("hidden")) updateReview();
  }, 1200);
}

window.recordCcnaMastery = record;
function run(){record();renderBankSuccess();renderHistory()}run();bindBankReview();document.addEventListener("DOMContentLoaded",run);document.addEventListener("click",()=>setTimeout(run,100));document.addEventListener("change",()=>setTimeout(run,100));setInterval(run,1200)})();
