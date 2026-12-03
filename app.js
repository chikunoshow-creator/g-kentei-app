import { QUESTIONS } from './questions.js';
import { TERMS } from './terms.js';
import { storage } from './js/storage.js';
import { QuizManager } from './js/quizManager.js';
import { TermsManager } from './js/termsManager.js';
import { analytics } from './js/analytics.js';
import { LEGAL_DOCS } from './js/legal.js';
import { INFO_CONFIG } from './js/infoConfig.js';

class GKenteiMasterApp {
  constructor() {
    this.currentMainTab = 'quiz';
    this.lastLearningTab = 'quiz';
    this.initDOM();
    this.initInfoSection();
    this.initTheme();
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
      terms: document.getElementById('section-terms'),
      info: document.getElementById('section-info')
    };
    this.tabButtons = {
      quiz: document.getElementById('tab-btn-quiz'),
      terms: document.getElementById('tab-btn-terms')
    };
    this.infoBtnEl = document.getElementById('btn-open-info');
    this.screens = {
      home: document.getElementById('screen-home'),
      quiz: document.getElementById('screen-quiz'),
      result: document.getElementById('screen-result')
    };
    this.toastEl = document.getElementById('toast');
    this.legalModalEl = document.getElementById('legal-modal');
    this.legalModalTitleEl = document.getElementById('legal-modal-title');
    this.legalModalBodyEl = document.getElementById('legal-modal-body');

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeLegalModal();
      }
    });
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
    this.lastLearningTab = tabName;
    this.tabSections.info?.classList.add('hidden');
    this.infoBtnEl?.classList.remove('active');

    if (tabName === 'quiz') {
      this.tabSections.quiz?.classList.remove('hidden');
      this.tabSections.terms?.classList.add('hidden');
      this.tabButtons.quiz?.classList.add('active');
      this.tabButtons.terms?.classList.remove('active');
      this.quiz.updateHomeStats();
      analytics.trackPageView('/g-kentei-app/', 'G検定 突破マスター｜問題集');
    } else {
      this.tabSections.quiz?.classList.add('hidden');
      this.tabSections.terms?.classList.remove('hidden');
      this.tabButtons.quiz?.classList.remove('active');
      this.tabButtons.terms?.classList.add('active');
      this.terms.updateBookmarkBanner();
      this.terms.renderTerms();
      analytics.trackPageView('/g-kentei-app/#terms', 'G検定 突破マスター｜単語帳');
    }
    analytics.trackEvent('select_tab', { tab_name: tabName });
  }

  switchScreen(screenName) {
    Object.values(this.screens).forEach(el => el?.classList.add('hidden'));
    this.screens[screenName]?.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (screenName === 'quiz') {
      analytics.trackPageView('/g-kentei-app/#quiz', 'G検定 突破マスター｜演習中');
    } else if (screenName === 'result') {
      analytics.trackPageView('/g-kentei-app/#result', 'G検定 突破マスター｜結果');
      const total = this.quiz.sessionAnswers.length;
      const pct = total > 0 ? Math.round((this.quiz.score / total) * 100) : 0;
      analytics.trackEvent('complete_quiz', {
        mode: this.quiz.currentMode,
        score: this.quiz.score,
        answered_count: total,
        accuracy_pct: pct
      });
    } else if (screenName === 'home') {
      analytics.trackPageView('/g-kentei-app/', 'G検定 突破マスター｜ホーム');
    }
  }

  // ===== 問題集メソッド（HTMLハンドラ委譲） =====
  showHome() {
    this.quiz.stopTimer();
    this.quiz.hideTimerUI();
    this.quiz.updateHomeStats();
    this.switchScreen('home');
  }

  startQuiz(mode) {
    this.quiz.startQuiz(mode);
    if (this.quiz.activeQuestions.length > 0) {
      analytics.trackEvent('start_quiz', {
        mode,
        question_count: this.quiz.activeQuestions.length
      });
    }
  }

  startChapterQuiz() {
    const ch = document.getElementById('quiz-chapter-select')?.value || 'all';
    this.quiz.startChapterQuiz();
    if (this.quiz.activeQuestions.length > 0) {
      analytics.trackEvent('start_quiz', {
        mode: 'chapter',
        chapter: ch,
        question_count: this.quiz.activeQuestions.length
      });
    }
  }

  abortQuiz() {
    const answeredCount = this.quiz.sessionAnswers.length;
    this.quiz.abortQuiz();
    if (answeredCount > 0) {
      analytics.trackEvent('abort_quiz', { answered_count: answeredCount });
    }
  }

  nextQuestion() { this.quiz.nextQuestion(); }
  copyResultForAI() {
    this.quiz.copyResultForAI();
    analytics.trackEvent('share_result', { method: 'copy' });
  }
  shareResultForAI() {
    this.quiz.shareResultForAI();
    analytics.trackEvent('share_result', { method: 'web_share' });
  }

  clearWrongHistory() {
    if (confirm('学習履歴・成績データをすべてリセットしますか？')) {
      storage.clearQuizHistory();
      this.quiz.updateHomeStats();
      this.showToast('学習履歴をリセットしました');
    }
  }

  // ===== 単語帳メソッド（HTMLハンドラ委譲） =====
  renderTerms() { this.terms.renderTerms(); }
  renderTermsList() { this.terms.renderTerms(); }
  setTermsViewMode(mode) {
    this.terms.setViewMode(mode);
    analytics.trackEvent('switch_terms_mode', { view_mode: mode });
  }
  toggleCardMode() { this.terms.toggleCardMode(); }
  toggleRapidTapAdvance() { this.terms.toggleRapidTapAdvance(); }
  toggleTermLearned(id, event) { this.terms.toggleTermLearned(id, event); }
  toggleRapidTermLearned(event) { this.terms.toggleRapidTermLearned(event); }
  handleRapidCardTap() { this.terms.handleRapidCardTap(); }
  prevRapidCard() { this.terms.prevRapidCard(); }
  nextRapidCard() { this.terms.nextRapidCard(); }
  resetRapidToFirst() { this.terms.resetRapidToFirst(); }
  resumeBookmark() {
    this.terms.resumeBookmark();
    analytics.trackEvent('resume_terms_bookmark');
  }
  dismissBookmark() { this.terms.dismissBookmark(); }
// ===== アプリ情報（Info）セクション =====
  initInfoSection() {
    const versionEl = document.getElementById('info-version-badge');
    const titleEl = document.getElementById('info-hero-title');
    const auxEl = document.getElementById('info-auxiliary-text');
    const amazonEl = document.getElementById('info-link-amazon');
    const amazonDiscEl = document.getElementById('info-amazon-disclosure');
    const bmacEl = document.getElementById('info-link-bmac');
    const contactEl = document.getElementById('info-link-contact');
    const creditListEl = document.getElementById('info-credit-list');

    if (versionEl) versionEl.textContent = INFO_CONFIG.version;
    if (titleEl) titleEl.textContent = INFO_CONFIG.appName;
    if (auxEl) auxEl.textContent = INFO_CONFIG.auxiliaryNotice;

    if (amazonEl) {
      if (INFO_CONFIG.links.amazonUrl) {
        amazonEl.href = INFO_CONFIG.links.amazonUrl;
      } else {
        amazonEl.classList.add('hidden');
      }
    }
    if (amazonDiscEl) {
      amazonDiscEl.textContent = INFO_CONFIG.links.amazonDisclosure || '';
    }
    if (bmacEl) {
      if (INFO_CONFIG.links.bmacUrl) {
        bmacEl.href = INFO_CONFIG.links.bmacUrl;
      } else {
        bmacEl.classList.add('hidden');
      }
    }
    if (contactEl) {
      if (INFO_CONFIG.links.contactUrl) {
        contactEl.href = INFO_CONFIG.links.contactUrl;
      } else {
        contactEl.classList.add('hidden');
      }
    }

    if (creditListEl && Array.isArray(INFO_CONFIG.credits)) {
      creditListEl.innerHTML = '';
      INFO_CONFIG.credits.forEach((item) => {
        const block = document.createElement('div');
        block.className = 'credit-item';

        const roleEl = document.createElement('div');
        roleEl.className = 'credit-role';
        roleEl.textContent = item.role;
        block.appendChild(roleEl);

        const namesEl = document.createElement('div');
        namesEl.className = 'credit-names';
        namesEl.textContent = item.names;
        block.appendChild(namesEl);

        if (item.note) {
          const noteEl = document.createElement('div');
          noteEl.className = 'credit-note';
          noteEl.textContent = item.note;
          block.appendChild(noteEl);
        }

        creditListEl.appendChild(block);
      });
    }
  }

  openInfo() {
    if (this.currentMainTab === 'info') {
      this.closeInfo();
      return;
    }
    this.lastLearningTab = this.currentMainTab === 'terms' ? 'terms' : 'quiz';
    this.currentMainTab = 'info';

    this.tabSections.quiz?.classList.add('hidden');
    this.tabSections.terms?.classList.add('hidden');
    this.tabSections.info?.classList.remove('hidden');

    this.tabButtons.quiz?.classList.remove('active');
    this.tabButtons.terms?.classList.remove('active');
    this.infoBtnEl?.classList.add('active');

    window.scrollTo({ top: 0, behavior: 'instant' });
    analytics.trackPageView('/g-kentei-app/#info', 'G検定 突破マスター｜アプリ情報');
    analytics.trackEvent('open_info');
  }

  closeInfo() {
    this.switchMainTab(this.lastLearningTab || 'quiz');
  }

  async shareApp() {
    const { shareTitle, shareText, shareUrl } = INFO_CONFIG.links;
    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl
        });
        analytics.trackEvent('share_app', { method: 'web_share' });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      this.showToast('アプリのURLをコピーしました！');
      analytics.trackEvent('share_app', { method: 'clipboard' });
    } catch {
      this.showToast('URLの共有に対応していません');
    }
  }  
// ===== 利用規約 ＆ プライバシーポリシー モーダル =====
  openLegalModal(type) {
    const doc = LEGAL_DOCS[type];
    if (!doc || !this.legalModalEl) return;

    if (this.legalModalTitleEl) {
      this.legalModalTitleEl.textContent = doc.title;
    }

    if (this.legalModalBodyEl) {
      this.legalModalBodyEl.innerHTML = '';

      const updatedEl = document.createElement('div');
      updatedEl.className = 'legal-updated-at';
      updatedEl.textContent = `最終改定日：${doc.updatedAt}`;
      this.legalModalBodyEl.appendChild(updatedEl);

      doc.sections.forEach((sec) => {
        const sectionEl = document.createElement('section');
        sectionEl.className = 'legal-section';

        const h4 = document.createElement('h4');
        h4.textContent = sec.heading;
        sectionEl.appendChild(h4);

        sec.paragraphs.forEach((text) => {
          const p = document.createElement('p');
          p.textContent = text;
          sectionEl.appendChild(p);
        });

        this.legalModalBodyEl.appendChild(sectionEl);
      });

      this.legalModalBodyEl.scrollTop = 0;
    }

    this.legalModalEl.classList.remove('hidden');
    document.body.classList.add('modal-open');
    analytics.trackEvent('view_legal', { doc_type: type });
  }

  closeLegalModal() {
    if (!this.legalModalEl || this.legalModalEl.classList.contains('hidden')) return;
    this.legalModalEl.classList.add('hidden');
    document.body.classList.remove('modal-open');
  }
  // ===== 外観テーマ（ライト / ダーク / 端末に従う） =====
  initTheme() {
    this.themeMediaQuery = window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

    this.applyTheme(storage.getTheme());

    if (this.themeMediaQuery) {
      const handleSystemChange = () => {
        if (storage.getTheme() === 'system') {
          this.applyTheme('system');
        }
      };
      if (this.themeMediaQuery.addEventListener) {
        this.themeMediaQuery.addEventListener('change', handleSystemChange);
      } else if (this.themeMediaQuery.addListener) {
        this.themeMediaQuery.addListener(handleSystemChange);
      }
    }
  }

  setTheme(theme) {
    const saved = storage.saveTheme(theme);
    this.applyTheme(saved);
    analytics.trackEvent('change_theme', { theme: saved });
  }

  applyTheme(theme) {
    const prefersDark = this.themeMediaQuery ? this.themeMediaQuery.matches : false;
    const resolved = (theme === 'dark' || (theme === 'system' && prefersDark)) ? 'dark' : 'light';

    document.documentElement.setAttribute('data-theme', resolved);

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', resolved === 'dark' ? '#0b1120' : '#2563eb');
    }

    ['system', 'light', 'dark'].forEach((key) => {
      const btn = document.getElementById(`theme-btn-${key}`);
      if (btn) {
        btn.classList.toggle('active', key === theme);
      }
    });
  }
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
