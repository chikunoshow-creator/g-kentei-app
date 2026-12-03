const STORAGE_KEYS = {
  wrongIds: 'gkentei_wrong_ids',
  stats: 'gkentei_question_stats',
  historySnapshots: 'gkentei_snapshots',
  learnedTerms: 'gkentei_terms_learned',
  termsBookmark: 'gkentei_terms_bookmark',
  termsSettings: 'gkentei_terms_settings',
  theme: 'gkentei_theme'
};

function safeGetJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.warn(`Storage parse error for ${key}:`, e);
    return fallback;
  }
}

function safeSetJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`Storage write error for ${key}:`, e);
  }
}

export const storage = {
  // ===== 問題集：ミス履歴 =====
  getWrongIds() {
    const data = safeGetJSON(STORAGE_KEYS.wrongIds, []);
    return Array.isArray(data) ? data : [];
  },

  saveWrongId(id) {
    const ids = new Set(this.getWrongIds());
    ids.add(id);
    safeSetJSON(STORAGE_KEYS.wrongIds, [...ids]);
  },

  removeWrongId(id) {
    const ids = new Set(this.getWrongIds());
    ids.delete(id);
    safeSetJSON(STORAGE_KEYS.wrongIds, [...ids]);
  },

  // ===== 問題集：Stats（正答率・苦手判定） =====
  getStats() {
    const data = safeGetJSON(STORAGE_KEYS.stats, {});
    return data && typeof data === 'object' ? data : {};
  },

  recordAnswerStats(questionId, isCorrect) {
    const stats = this.getStats();
    if (!stats[questionId]) {
      stats[questionId] = { answered: 0, correct: 0, rate: 0, status: 'insufficient' };
    }

    const item = stats[questionId];
    item.answered += 1;
    if (isCorrect) item.correct += 1;
    item.rate = Math.round((item.correct / item.answered) * 100);

    if (item.answered < 2) {
      item.status = 'insufficient';
    } else if (item.rate >= 80) {
      item.status = 'master';
    } else if (item.rate >= 60) {
      item.status = 'review';
    } else {
      item.status = 'weak';
    }

    safeSetJSON(STORAGE_KEYS.stats, stats);
  },

  // ===== 問題集：セッションスナップショット =====
  getSnapshots() {
    const data = safeGetJSON(STORAGE_KEYS.historySnapshots, []);
    return Array.isArray(data) ? data : [];
  },

  saveSessionSnapshot(sessionData) {
    const snapshots = this.getSnapshots();
    snapshots.unshift(sessionData);
    if (snapshots.length > 50) snapshots.pop();
    safeSetJSON(STORAGE_KEYS.historySnapshots, snapshots);
  },

  clearQuizHistory() {
    localStorage.removeItem(STORAGE_KEYS.wrongIds);
    localStorage.removeItem(STORAGE_KEYS.stats);
    localStorage.removeItem(STORAGE_KEYS.historySnapshots);
  },

  // ===== 単語帳：習得スター =====
  getLearnedTermIds() {
    const data = safeGetJSON(STORAGE_KEYS.learnedTerms, []);
    return Array.isArray(data) ? data : [];
  },

  toggleTermLearned(termId) {
    const ids = new Set(this.getLearnedTermIds());
    if (ids.has(termId)) {
      ids.delete(termId);
    } else {
      ids.add(termId);
    }
    safeSetJSON(STORAGE_KEYS.learnedTerms, [...ids]);
    return ids;
  },

  // ===== 単語帳：サクサクモードの栞（ブックマーク） =====
  getTermsBookmark() {
    return safeGetJSON(STORAGE_KEYS.termsBookmark, null);
  },

  saveTermsBookmark(bookmark) {
    safeSetJSON(STORAGE_KEYS.termsBookmark, bookmark);
  },

  clearTermsBookmark() {
    localStorage.removeItem(STORAGE_KEYS.termsBookmark);
  },

  // ===== 単語帳：表示設定（表示モード・タップ送り設定） =====
  getTermsSettings() {
    return safeGetJSON(STORAGE_KEYS.termsSettings, {
      viewMode: 'list',      // 'list' | 'rapid'
      tapAdvance: false      // 裏面タップで次へ進むか
    });
  },

  saveTermsSettings(settings) {
    safeSetJSON(STORAGE_KEYS.termsSettings, settings);
  },

  // ===== アプリ外観：テーマ設定（system / light / dark） =====
  getTheme() {
    try {
      const val = localStorage.getItem(STORAGE_KEYS.theme);
      return ['system', 'light', 'dark'].includes(val) ? val : 'system';
    } catch (e) {
      console.warn('Storage read error for theme:', e);
      return 'system';
    }
  },

  saveTheme(theme) {
    const safeTheme = ['system', 'light', 'dark'].includes(theme) ? theme : 'system';
    try {
      localStorage.setItem(STORAGE_KEYS.theme, safeTheme);
    } catch (e) {
      console.warn('Storage write error for theme:', e);
    }
    return safeTheme;
  }
};
