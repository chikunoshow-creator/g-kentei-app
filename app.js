import { QUESTIONS } from './questions.js';
import { TERMS } from './terms.js';
import { storage } from './js/storage.js';
import { QuizManager } from './js/quizManager.js';
import { TermsManager } from './js/termsManager.js';

class GKenteiMasterApp {
  constructor() {
    this.currentMainTab = 'quiz';
    this.initDOM();

    this.quiz = new QuizManager(
      () => this.getQuestions(),
      (msg) => this.showToast(msg),
      (screen) => this.switchScreen(screen)
    );

    this.terms = new TermsManager(
      () => this.getTerms(),
      (msg) => this.showToast(msg)
    );

    this.quiz.updateHomeStats();

    setTimeout(() => {
      this.terms.renderTerms();
      this.terms.updateBookmarkBanner();
    }, 100);
  }

  initDOM() {
    this.tabSections = {
      quiz: document.getElementById('section-quiz'),
      terms: document.getElementById('section-terms')
    };
    this.tabButtons = {
      quiz: document.getElementById('tab-btn-quiz'),
      terms: document.getElementById('tab-btn-terms')
    };
    this.screens = {
      home: document.getElementById('screen-home'),
      quiz: document.getElementById('screen-quiz'),
      result: document.getElementById('screen-result')
    };
    this.toastEl = document.getElementById('toast');
  }

  showToast(message) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    setTimeout(() => this.toastEl.classList.remove('show'), 2500);
  }

  getQuestions() {
    return typeof QUESTIONS !== 'undefined' && Array.isArray(QUESTIONS) ? QUESTIONS : [];
  }

  getTerms() {
    return typeof TERMS !== 'undefined' && Array.isArray(TERMS) ? TERMS : [];
  }

  switchMainTab(tabName) {
    this.currentMainTab = tabName;
    if (tabName === 'quiz') {
      this.tabSections.quiz?.classList.remove('hidden');
      this.tabSections.terms?.classList.add('hidden');
      this.tabButtons.quiz?.classList.add('active');
      this.tabButtons.terms?.classList.remove('active');
      this.quiz.updateHomeStats();
    } else {
      this.tabSections.quiz?.classList.add('hidden');
      this.tabSections.terms?.classList.remove('hidden');
      this.tabButtons.quiz?.classList.remove('active');
      this.tabButtons.terms?.classList.add('active');
      this.terms.updateBookmarkBanner();
      this.terms.renderTerms();
    }
  }

  switchScreen(screenName) {
    Object.values(this.screens).forEach(el => el?.classList.add('hidden'));
    this.screens[screenName]?.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ===== 問題集メソッド（HTMLハンドラ委譲） =====
  showHome() {
    this.quiz.stopTimer();
    this.quiz.hideTimerUI();
    this.quiz.updateHomeStats();
    this.switchScreen('home');
  }

  startQuiz(mode) { this.quiz.startQuiz(mode); }
  startChapterQuiz() { this.quiz.startChapterQuiz(); }
  abortQuiz() { this.quiz.abortQuiz(); }
  nextQuestion() { this.quiz.nextQuestion(); }
  copyResultForAI() { this.quiz.copyResultForAI(); }
  shareResultForAI() { this.quiz.shareResultForAI(); }

  clearWrongHistory() {
    if (confirm('学習履歴・成績データをすべてリセットしますか？')) {
      storage.clearQuizHistory();
      this.quiz.updateHomeStats();
      this.showToast('学習履歴をリセットしました');
    }
  }

  // ===== 単語帳メソッド（HTMLハンドラ委譲） =====
  renderTerms() { this.terms.renderTerms(); }
  renderTermsList() { this.terms.renderTerms(); } // 後方互換エイリアス
  setTermsViewMode(mode) { this.terms.setViewMode(mode); }
  toggleCardMode() { this.terms.toggleCardMode(); }
  toggleRapidTapAdvance() { this.terms.toggleRapidTapAdvance(); }
  toggleTermLearned(id, event) { this.terms.toggleTermLearned(id, event); }
  toggleRapidTermLearned(event) { this.terms.toggleRapidTermLearned(event); }
  handleRapidCardTap() { this.terms.handleRapidCardTap(); }
  prevRapidCard() { this.terms.prevRapidCard(); }
  nextRapidCard() { this.terms.nextRapidCard(); }
  resetRapidToFirst() { this.terms.resetRapidToFirst(); }
  resumeBookmark() { this.terms.resumeBookmark(); }
  dismissBookmark() { this.terms.dismissBookmark(); }

  // ===== PWA強制更新 =====
  async forceUpdateApp() {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        await reg.unregister();
      }
    }
    alert('キャッシュを完全クリアして再読み込みします！');
    window.location.reload(true);
  }
}

const app = new GKenteiMasterApp();
window.app = app;
