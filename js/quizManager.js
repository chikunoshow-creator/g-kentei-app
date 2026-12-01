import { storage } from './storage.js';

export const CHAPTER_NAMES = {
  1: '第1章：人工知能（AI）とは',
  2: '第2章：人工知能をめぐる動向',
  3: '第3章：機械学習の具体的手法',
  4: '第4章：ディープラーニングの概要',
  5: '第5章：ディープラーニングの要素技術',
  6: '第6章：ディープラーニングの応用編',
  7: '第7章：AIの社会実装に向けて',
  8: '第8章：AIの法律と倫理'
};

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class QuizManager {
  constructor(getQuestionsFn, showToastFn, onNavigateScreenFn) {
    this.getQuestions = getQuestionsFn;
    this.showToast = showToastFn;
    this.onNavigateScreen = onNavigateScreenFn;

    this.currentMode = 'random';
    this.currentModeLabel = '⚡️ ランダム演習';
    this.activeQuestions = [];
    this.currentIndex = 0;
    this.score = 0;
    this.isAnswered = false;
    this.sessionAnswers = [];

    // 模擬試験タイマー管理（Date.now差分方式）
    this.MOCK_DURATION_MS = 60 * 60 * 1000; // 60分
    this.MOCK_QUESTION_COUNT = 60;
    this.mockEndTime = null;
    this.timerIntervalId = null;

    this.initChapterSelectLabels();
  }

  initChapterSelectLabels() {
    const questions = this.getQuestions();
    const selectEl = document.getElementById('quiz-chapter-select');
    if (!selectEl || questions.length === 0) return;

    const counts = {};
    questions.forEach(q => {
      counts[q.chapter] = (counts[q.chapter] || 0) + 1;
    });

    Array.from(selectEl.options).forEach(opt => {
      if (opt.value === 'all') {
        opt.textContent = `すべての章（全${questions.length}問）`;
      } else {
        const ch = Number(opt.value);
        const baseName = CHAPTER_NAMES[ch] || `第${ch}章`;
        opt.textContent = `${baseName}（${counts[ch] || 0}問）`;
      }
    });
  }

  updateHomeStats() {
    const questions = this.getQuestions();
    const stats = storage.getStats();
    let weakCount = 0;
    let masterCount = 0;
    let answeredCount = 0;

    Object.keys(stats).forEach(id => {
      answeredCount++;
      if (stats[id].status === 'weak') weakCount++;
      if (stats[id].status === 'master') masterCount++;
    });

    const poolEl = document.getElementById('total-pool-count');
    if (poolEl) poolEl.textContent = questions.length;

    const weakEl = document.getElementById('stat-weak-count');
    if (weakEl) weakEl.textContent = weakCount;

    const masterEl = document.getElementById('stat-master-count');
    if (masterEl) masterEl.textContent = masterCount;

    const answeredEl = document.getElementById('stat-answered-count');
    if (answeredEl) answeredEl.textContent = `${answeredCount}/${questions.length}`;

    const wrongCount = storage.getWrongIds().length;
    const reviewBtn = document.getElementById('btn-review');
    if (reviewBtn) {
      reviewBtn.textContent = wrongCount === 0
        ? '❌ 復習するミス問題はありません'
        : `❌ 直近ミス問題を復習 (${wrongCount}問)`;
      reviewBtn.style.opacity = wrongCount === 0 ? '0.5' : '1';
    }

    const weakBtn = document.getElementById('btn-weak');
    if (weakBtn) {
      weakBtn.textContent = weakCount === 0
        ? '⚠️ 苦手特訓 (該当なし)'
        : `⚠️ 苦手特訓モード (${weakCount}問)`;
      weakBtn.style.opacity = weakCount === 0 ? '0.5' : '1';
    }

    this.initChapterSelectLabels();
  }

  // 全8章からバランスよく60問を抽出する
  pickBalancedMockQuestions(allQuestions, targetCount) {
    if (allQuestions.length <= targetCount) {
      return shuffleArray(allQuestions);
    }

    const byChapter = {};
    allQuestions.forEach(q => {
      if (!byChapter[q.chapter]) byChapter[q.chapter] = [];
      byChapter[q.chapter].push(q);
    });

    const chapters = Object.keys(byChapter).sort((a, b) => Number(a) - Number(b));
    chapters.forEach(ch => {
      byChapter[ch] = shuffleArray(byChapter[ch]);
    });

    const selected = [];
    const selectedIds = new Set();

    // 比率に応じて各章から抽出（最低1問保証）
    chapters.forEach(ch => {
      const pool = byChapter[ch];
      const quota = Math.max(1, Math.round((pool.length / allQuestions.length) * targetCount));
      const takeCount = Math.min(pool.length, quota);
      for (let i = 0; i < takeCount; i++) {
        selected.push(pool[i]);
        selectedIds.add(pool[i].id);
      }
    });

    // 過不足の調整
    if (selected.length > targetCount) {
      return shuffleArray(selected).slice(0, targetCount);
    }

    if (selected.length < targetCount) {
      const remaining = shuffleArray(allQuestions.filter(q => !selectedIds.has(q.id)));
      while (selected.length < targetCount && remaining.length > 0) {
        selected.push(remaining.pop());
      }
    }

    return shuffleArray(selected);
  }

  startQuiz(mode) {
    const questions = this.getQuestions();
    if (questions.length === 0) {
      alert('問題データ（questions.js）が読み込めていません。\nホーム画面の「🔄 最新版に強制更新」を押すか、少し待って再読み込みしてください！');
      return;
    }

    this.stopTimer();
    this.currentMode = mode;
    this.currentIndex = 0;
    this.score = 0;
    this.sessionAnswers = [];

    if (mode === 'random') {
      this.currentModeLabel = '⚡️ ランダム10問';
      this.activeQuestions = shuffleArray(questions).slice(0, 10);
    } else if (mode === 'wrong') {
      const wrongIds = storage.getWrongIds();
      if (wrongIds.length === 0) {
        alert('現在、復習対象の問題はありません！');
        return;
      }
      this.currentModeLabel = '❌ ミス問題復習';
      this.activeQuestions = questions.filter(q => wrongIds.includes(q.id));
    } else if (mode === 'weak') {
      const stats = storage.getStats();
      const weakIds = Object.keys(stats)
        .filter(id => stats[id].status === 'weak')
        .map(id => Number(id));
      if (weakIds.length === 0) {
        alert('正答率60%未満の「苦手問題」は現在ありません！素晴らしいです！');
        return;
      }
      this.currentModeLabel = '⚠️ 苦手特訓演習';
      this.activeQuestions = questions.filter(q => weakIds.includes(q.id));
    } else if (mode === 'mock') {
      const count = Math.min(this.MOCK_QUESTION_COUNT, questions.length);
      this.currentModeLabel = `⏱ 本番模擬試験（${count}問）`;
      this.activeQuestions = this.pickBalancedMockQuestions(questions, count);
    }

    if (this.activeQuestions.length === 0) {
      alert('出題できる問題がありませんでした。');
      return;
    }

    this.onNavigateScreen('quiz');

    if (mode === 'mock') {
      this.startMockTimer();
    } else {
      this.hideTimerUI();
    }

    this.renderQuestion();
  }

  // ① 章別集中演習スタート
  startChapterQuiz() {
    const questions = this.getQuestions();
    if (questions.length === 0) {
      alert('問題データが読み込めていません。');
      return;
    }

    const chapterVal = document.getElementById('quiz-chapter-select')?.value || 'all';
    const countVal = document.getElementById('quiz-count-select')?.value || '10';

    let pool = chapterVal === 'all'
      ? [...questions]
      : questions.filter(q => String(q.chapter) === chapterVal);

    if (pool.length === 0) {
      alert('選択された章の問題が見つかりませんでした。');
      return;
    }

    this.stopTimer();
    this.hideTimerUI();

    pool = shuffleArray(pool);
    const selected = countVal === 'all' ? pool : pool.slice(0, Number(countVal));

    this.currentMode = 'chapter';
    const chLabel = chapterVal === 'all' ? '全章' : `第${chapterVal}章`;
    this.currentModeLabel = `🎯 ${chLabel}集中 (${selected.length}問)`;
    this.activeQuestions = selected;
    this.currentIndex = 0;
    this.score = 0;
    this.sessionAnswers = [];

    this.onNavigateScreen('quiz');
    this.renderQuestion();
  }

  // ② タイマー制御
  startMockTimer() {
    const timerEl = document.getElementById('quiz-timer');
    if (timerEl) {
      timerEl.classList.remove('hidden', 'is-urgent');
    }

    this.mockEndTime = Date.now() + this.MOCK_DURATION_MS;
    this.updateTimerDisplay();

    this.timerIntervalId = setInterval(() => {
      const remainingMs = this.mockEndTime - Date.now();
      if (remainingMs <= 0) {
        this.stopTimer();
        this.updateTimerDisplay(0);
        alert('⏱ 制限時間（60分）になりました！\nここまでの解答で自動採点を行います。');
        this.showResult({ isTimeout: true });
      } else {
        this.updateTimerDisplay(remainingMs);
      }
    }, 500);
  }

  updateTimerDisplay(forcedMs = null) {
    const timerEl = document.getElementById('quiz-timer');
    if (!timerEl) return;

    const remainingMs = forcedMs !== null
      ? forcedMs
      : Math.max(0, (this.mockEndTime || Date.now()) - Date.now());

    const totalSec = Math.ceil(remainingMs / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    const formatted = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;

    timerEl.textContent = `⏱ ${formatted}`;
    if (totalSec <= 300) {
      timerEl.classList.add('is-urgent');
    } else {
      timerEl.classList.remove('is-urgent');
    }
  }

  hideTimerUI() {
    const timerEl = document.getElementById('quiz-timer');
    if (timerEl) {
      timerEl.classList.add('hidden');
      timerEl.classList.remove('is-urgent');
    }
  }

  stopTimer() {
    if (this.timerIntervalId !== null) {
      clearInterval(this.timerIntervalId);
      this.timerIntervalId = null;
    }
    this.mockEndTime = null;
  }

  // ③ 中断・即時解説機能
  abortQuiz() {
    const answeredCount = this.sessionAnswers.length;
    if (answeredCount === 0) {
      if (confirm('まだ1問も解答していません。演習を終了してホームに戻りますか？')) {
        this.stopTimer();
        this.hideTimerUI();
        this.updateHomeStats();
        this.onNavigateScreen('home');
      }
      return;
    }

    if (confirm(`ここまでの解答（${answeredCount}問）で暫定採点し、解説を確認しますか？`)) {
      this.stopTimer();
      this.showResult({ isAborted: true });
    }
  }

  renderQuestion() {
    this.isAnswered = false;
    const q = this.activeQuestions[this.currentIndex];
    if (!q) return;

    const total = this.activeQuestions.length;

    const modeEl = document.getElementById('quiz-mode-label');
    if (modeEl) modeEl.textContent = this.currentModeLabel;

    const progText = document.getElementById('quiz-progress-text');
    if (progText) progText.textContent = `${this.currentIndex + 1} / ${total}`;

    const progBar = document.getElementById('quiz-progress-bar');
    if (progBar) progBar.style.width = `${((this.currentIndex + 1) / total) * 100}%`;

    const qText = document.getElementById('question-text');
    if (qText) qText.textContent = `Q${this.currentIndex + 1}. ${q.question}`;

    const optionsContainer = document.getElementById('options-container');
    optionsContainer.innerHTML = '';
    const badges = ['A', 'B', 'C', 'D'];

    q.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      btn.innerHTML = `<span class="option-badge">${badges[idx]}</span><span>${escapeHtml(optText)}</span>`;
      btn.onclick = () => this.handleAnswer(idx);
      optionsContainer.appendChild(btn);
    });

    const expBox = document.getElementById('explanation-container');
    if (expBox) expBox.style.display = 'none';

    const nextBtn = document.getElementById('btn-next');
    if (nextBtn) nextBtn.classList.add('hidden');
  }

  handleAnswer(selectedIndex) {
    if (this.isAnswered) return;
    this.isAnswered = true;

    const q = this.activeQuestions[this.currentIndex];
    const isCorrect = selectedIndex === q.answer;
    const optionButtons = document.querySelectorAll('.option-btn');

    this.sessionAnswers.push({
      id: q.id,
      chapter: q.chapter,
      question: q.question,
      options: q.options,
      selectedIndex: selectedIndex,
      correctIndex: q.answer,
      isCorrect: isCorrect,
      explanation: q.explanation
    });

    storage.recordAnswerStats(q.id, isCorrect);

    if (isCorrect) {
      this.score++;
      if (this.currentMode === 'wrong') {
        storage.removeWrongId(q.id);
      }
    } else {
      storage.saveWrongId(q.id);
    }

    const isMock = this.currentMode === 'mock';

    optionButtons.forEach((btn, idx) => {
      btn.disabled = true;
      if (isMock) {
        // 本番模試ではその場で正誤を出さず、選択した選択肢だけハイライト
        if (idx === selectedIndex) {
          btn.classList.add('selected');
        }
      } else {
        if (idx === q.answer) {
          btn.classList.add('correct');
        } else if (idx === selectedIndex) {
          btn.classList.add('wrong');
        }
      }
    });

    if (!isMock) {
      const expBox = document.getElementById('explanation-container');
      const expJudge = document.getElementById('explanation-judgement');
      const expText = document.getElementById('explanation-text');

      expJudge.textContent = isCorrect ? '正解！ 見事です！' : '不正解… ここで定着させましょう！';
      expJudge.className = `explanation-badge ${isCorrect ? 'correct' : 'wrong'}`;
      expText.style.whiteSpace = 'pre-line';
      expText.textContent = q.explanation;
      expBox.style.display = 'block';
    }

    const nextBtn = document.getElementById('btn-next');
    const isLast = this.currentIndex + 1 >= this.activeQuestions.length;
    if (isMock) {
      nextBtn.textContent = isLast ? '試験を終了して採点する →' : '次の問題へ →';
    } else {
      nextBtn.textContent = isLast ? '結果を見る →' : '次の問題へ →';
    }
    nextBtn.classList.remove('hidden');
  }

  nextQuestion() {
    this.currentIndex++;
    if (this.currentIndex < this.activeQuestions.length) {
      this.renderQuestion();
    } else {
      this.showResult();
    }
  }

  showResult(options = {}) {
    const { isAborted = false, isTimeout = false } = options;
    this.stopTimer();
    this.hideTimerUI();

    const answeredTotal = this.sessionAnswers.length;
    const plannedTotal = this.activeQuestions.length;

    storage.saveSessionSnapshot({
      timestamp: new Date().toISOString(),
      mode: this.currentMode,
      modeLabel: this.currentModeLabel,
      score: this.score,
      total: answeredTotal,
      plannedTotal: plannedTotal,
      isAborted,
      isTimeout,
      answers: this.sessionAnswers
    });

    this.onNavigateScreen('result');

    const badgeEl = document.getElementById('result-mode-badge');
    if (badgeEl) {
      if (isTimeout) {
        badgeEl.textContent = `⏱ 時間切れ自動採点（${answeredTotal} / ${plannedTotal}問解答）`;
      } else if (isAborted) {
        badgeEl.textContent = `⏸ 途中採点（${answeredTotal} / ${plannedTotal}問解答）`;
      } else {
        badgeEl.textContent = `${this.currentModeLabel} RESULT`;
      }
    }

    document.getElementById('result-score-text').textContent = `${this.score} / ${answeredTotal}`;

    let comment = '';
    const rate = answeredTotal > 0 ? this.score / answeredTotal : 0;
    const pct = Math.round(rate * 100);

    if (this.currentMode === 'mock' && !isAborted) {
      if (pct >= 70) {
        comment = `正答率 ${pct}%！合格圏内です！本番もこの調子でいきましょう！`;
      } else if (pct >= 60) {
        comment = `正答率 ${pct}%！あと一歩で合格ライン！下の章別分析で弱点を補強しよう！`;
      } else {
        comment = `正答率 ${pct}%。間違えた章を中心に復習して合格力を固めましょう！`;
      }
    } else {
      if (rate === 1) {
        comment = '全問正解！完璧な理解度です！';
      } else if (rate >= 0.7) {
        comment = `正答率 ${pct}%！合格ライン到達！この調子で進めましょう。`;
      } else {
        comment = `正答率 ${pct}%。間違えた問題をしっかり復習して知識を定着させましょう！`;
      }
    }
    document.getElementById('result-comment-text').textContent = comment;

    this.renderChapterSummary();

    const wrongIds = storage.getWrongIds();
    const reviewBtn = document.getElementById('btn-result-review');
    if (reviewBtn) reviewBtn.style.display = wrongIds.length > 0 ? 'block' : 'none';

    this.renderReviewList();
  }

  renderChapterSummary() {
    const boxEl = document.getElementById('result-chapter-summary');
    const listEl = document.getElementById('chapter-summary-list');
    if (!boxEl || !listEl) return;

    const chStats = {};
    this.sessionAnswers.forEach(ans => {
      const ch = ans.chapter || 0;
      if (!chStats[ch]) chStats[ch] = { total: 0, correct: 0 };
      chStats[ch].total += 1;
      if (ans.isCorrect) chStats[ch].correct += 1;
    });

    const chapters = Object.keys(chStats).sort((a, b) => Number(a) - Number(b));
    if (chapters.length <= 1 && this.currentMode !== 'mock') {
      boxEl.classList.add('hidden');
      return;
    }

    listEl.innerHTML = '';
    chapters.forEach(ch => {
      const item = chStats[ch];
      const pct = Math.round((item.correct / item.total) * 100);
      let barColor = 'var(--danger)';
      if (pct >= 80) barColor = 'var(--success)';
      else if (pct >= 60) barColor = 'var(--primary)';

      const row = document.createElement('div');
      row.className = 'chapter-summary-row';
      row.innerHTML = `
        <div class="chapter-summary-meta">
          <span>${escapeHtml(CHAPTER_NAMES[ch] || `第${ch}章`)}</span>
          <span>${item.correct} / ${item.total}問 (${pct}%)</span>
        </div>
        <div class="chapter-summary-bar-bg">
          <div class="chapter-summary-bar-fill" style="width: ${pct}%; background: ${barColor};"></div>
        </div>
      `;
      listEl.appendChild(row);
    });

    boxEl.classList.remove('hidden');
  }

  renderReviewList() {
    const container = document.getElementById('review-list-container');
    if (!container) return;
    container.innerHTML = '';
    const badges = ['A', 'B', 'C', 'D'];

    this.sessionAnswers.forEach((ans, index) => {
      const item = document.createElement('div');
      item.className = `review-item ${ans.isCorrect ? 'is-correct' : 'is-wrong'}`;

      const userChoiceText = `${badges[ans.selectedIndex]}: ${ans.options[ans.selectedIndex]}`;
      const correctChoiceText = `${badges[ans.correctIndex]}: ${ans.options[ans.correctIndex]}`;
      const chTag = ans.chapter ? `（第${ans.chapter}章）` : '';

      item.innerHTML = `
        <div class="review-meta">
          <span>Q${index + 1} ${escapeHtml(chTag)}</span>
          <span class="${ans.isCorrect ? 'badge-correct' : 'badge-wrong'}">
            ${ans.isCorrect ? '⭕️ 正解' : '❌ 不正解'}
          </span>
        </div>
        <div class="review-question-text">${escapeHtml(ans.question)}</div>
        <div class="review-answer-box">
          <div><strong>あなたの回答:</strong> <span style="color: ${ans.isCorrect ? 'var(--success)' : 'var(--danger)'}">${escapeHtml(userChoiceText)}</span></div>
          ${!ans.isCorrect ? `<div><strong>正解:</strong> <span style="color: var(--success); font-weight: bold;">${escapeHtml(correctChoiceText)}</span></div>` : ''}
        </div>
        <div class="review-exp">${escapeHtml(ans.explanation)}</div>
      `;
      container.appendChild(item);
    });
  }

  generateAITextReport() {
    const total = this.sessionAnswers.length;
    const rate = total > 0 ? Math.round((this.score / total) * 100) : 0;
    const badges = ['A', 'B', 'C', 'D'];

    let report = `【G検定 演習結果レポート】\n`;
    report += `モード: ${this.currentModeLabel}\n`;
    report += `スコア: ${this.score} / ${total} 問 (正解率: ${rate}%)\n\n`;
    report += `--- 各問の回答詳細 ---\n`;

    this.sessionAnswers.forEach((ans, idx) => {
      report += `\n[Q${idx + 1}${ans.chapter ? ` / 第${ans.chapter}章` : ''}] ${ans.isCorrect ? '⭕️ 正解' : '❌ 不正解'}\n`;
      report += `問題: ${ans.question}\n`;
      report += `回答: ${badges[ans.selectedIndex]}. ${ans.options[ans.selectedIndex]}\n`;
      if (!ans.isCorrect) {
        report += `正解: ${badges[ans.correctIndex]}. ${ans.options[ans.correctIndex]}\n`;
      }
      report += `解説:\n${ans.explanation}\n`;
    });

    report += `\n----------------------\n※苦手分野の分析とアドバイスをお願いします！`;
    return report;
  }

  async copyResultForAI() {
    const text = this.generateAITextReport();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      this.showToast('📋 コピー完了！ AIに貼り付けてね');
    } catch (err) {
      alert('コピーに失敗しました。');
    }
  }

  async shareResultForAI() {
    const text = this.generateAITextReport();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'G検定 演習結果レポート', text: text });
      } catch (err) {}
    } else {
      this.copyResultForAI();
    }
  }
}
