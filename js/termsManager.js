import { storage } from './storage.js';

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class TermsManager {
  constructor(getTermsFn, showToastFn) {
    this.getTerms = getTermsFn;
    this.showToast = showToastFn;

    const settings = storage.getTermsSettings();
    this.viewMode = settings.viewMode || 'list'; // 'list' | 'rapid'
    this.tapAdvance = Boolean(settings.tapAdvance);
    this.cardFrontMode = 'term'; // 'term' | 'meaning'

    this.rapidList = [];
    this.rapidIndex = 0;
    this.rapidIsBack = false;
    this.isRestoringBookmark = false;

    this._searchDebounceTimer = null;
    this._lastSearchInputVal = '';

    this.syncControlsFromState();
    this.updateBookmarkBanner();
  }

  syncControlsFromState() {
    const btnList = document.getElementById('btn-view-list');
    const btnRapid = document.getElementById('btn-view-rapid');
    const rapidOptionsBar = document.getElementById('rapid-options-bar');
    const rapidPlayer = document.getElementById('terms-rapid-player');
    const cardList = document.getElementById('terms-card-list');
    const hintLabel = document.getElementById('terms-hint-label');
    const tapAdvanceCheck = document.getElementById('rapid-tap-advance');

    if (tapAdvanceCheck) tapAdvanceCheck.checked = this.tapAdvance;

    if (this.viewMode === 'rapid') {
      btnList?.classList.remove('active');
      btnRapid?.classList.add('active');
      rapidOptionsBar?.classList.remove('hidden');
      rapidPlayer?.classList.remove('hidden');
      cardList?.classList.add('hidden');
      if (hintLabel) {
        hintLabel.textContent = this.tapAdvance
          ? '⚡️ サクサクモード：タップで表裏切替 ➔ もう一度タップで次の単語へ'
          : '⚡️ サクサクモード：カードタップで瞬間表裏切替 ／ 下のボタンで前後移動';
      }
    } else {
      btnList?.classList.add('active');
      btnRapid?.classList.remove('active');
      rapidOptionsBar?.classList.add('hidden');
      rapidPlayer?.classList.add('hidden');
      cardList?.classList.remove('hidden');
      if (hintLabel) {
        hintLabel.textContent = '💡 カードをタップすると表裏が切り替わります';
      }
    }

    const modeLabelEl = document.getElementById('terms-mode-label');
    if (modeLabelEl) {
      modeLabelEl.textContent = this.cardFrontMode === 'term'
        ? 'モード: 【表】用語 ➔ 【裏】意味'
        : 'モード: 【表】意味 ➔ 【裏】用語';
    }
  }

  getFilterValues() {
    return {
      searchKeyword: (document.getElementById('terms-search-input')?.value || '').trim().toLowerCase(),
      chapterFilter: document.getElementById('terms-chapter-filter')?.value || 'all',
      statusFilter: document.getElementById('terms-status-filter')?.value || 'all'
    };
  }

  getFilteredTerms() {
    const terms = this.getTerms();
    const { searchKeyword, chapterFilter, statusFilter } = this.getFilterValues();
    const learnedIds = new Set(storage.getLearnedTermIds());

    return terms.filter(t => {
      const matchKeyword =
        !searchKeyword ||
        t.term.toLowerCase().includes(searchKeyword) ||
        t.meaning.toLowerCase().includes(searchKeyword);
      const matchChapter = chapterFilter === 'all' || String(t.chapter) === chapterFilter;
      const isLearned = learnedIds.has(t.id);
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'learned' && isLearned) ||
        (statusFilter === 'unlearned' && !isLearned);
      return matchKeyword && matchChapter && matchStatus;
    });
  }

  updateSummaryStats(filteredCount) {
    const terms = this.getTerms();
    const learnedIds = new Set(storage.getLearnedTermIds());

    const countInfo = document.getElementById('terms-count-info');
    if (countInfo) countInfo.textContent = `表示中: ${filteredCount} / 全${terms.length}語`;

    const learnRate = terms.length > 0 ? Math.round((learnedIds.size / terms.length) * 100) : 0;
    const progInfo = document.getElementById('terms-progress-info');
    if (progInfo) progInfo.textContent = `習得率: ${learnRate}% (${learnedIds.size}/${terms.length})`;
  }

  setViewMode(mode) {
    this.viewMode = mode;
    storage.saveTermsSettings({
      viewMode: this.viewMode,
      tapAdvance: this.tapAdvance
    });
    this.syncControlsFromState();
    this.renderTerms();
  }

  toggleRapidTapAdvance() {
    const checkbox = document.getElementById('rapid-tap-advance');
    this.tapAdvance = Boolean(checkbox?.checked);
    storage.saveTermsSettings({
      viewMode: this.viewMode,
      tapAdvance: this.tapAdvance
    });
    this.syncControlsFromState();
    this.renderRapidCard();
  }

  toggleCardMode() {
    this.cardFrontMode = this.cardFrontMode === 'term' ? 'meaning' : 'term';
    this.rapidIsBack = false;
    this.syncControlsFromState();
    this.renderTerms();
  }

  renderTerms() {
    const searchInput = document.getElementById('terms-search-input');
    const currentKeyword = searchInput ? searchInput.value : '';
    const isTypingSearch =
      this.viewMode === 'list' &&
      document.activeElement === searchInput &&
      currentKeyword !== this._lastSearchInputVal;

    this._lastSearchInputVal = currentKeyword;

    if (this._searchDebounceTimer) {
      clearTimeout(this._searchDebounceTimer);
      this._searchDebounceTimer = null;
    }

    if (isTypingSearch) {
      this._searchDebounceTimer = setTimeout(() => {
        this._searchDebounceTimer = null;
        this._executeRenderTerms();
      }, 150);
      return;
    }

    this._executeRenderTerms();
  }

  _executeRenderTerms() {
    const filtered = this.getFilteredTerms();
    this.updateSummaryStats(filtered.length);
    this.syncControlsFromState();

    if (this.viewMode === 'rapid') {
      this.rapidList = filtered;
      if (this.rapidIndex >= this.rapidList.length) {
        this.rapidIndex = Math.max(0, this.rapidList.length - 1);
      }
      if (!this.isRestoringBookmark) {
        this.rapidIsBack = false;
      }
      this.renderRapidCard();
      if (!this.isRestoringBookmark && this.rapidList.length > 0) {
        this.saveCurrentBookmark();
      }
    } else {
      this.renderListView(filtered);
    }
  }

  // 通常（3D）一覧描画（DocumentFragment + イベント委譲で高速化）
  renderListView(filtered) {
    const learnedIds = new Set(storage.getLearnedTermIds());
    const container = document.getElementById('terms-card-list');
    if (!container) return;

    if (!container.dataset.delegated) {
      container.addEventListener('click', (e) => {
        const learnBtn = e.target.closest('.term-learn-btn');
        if (learnBtn) {
          e.stopPropagation();
          e.preventDefault();
          const termId = Number(learnBtn.dataset.termId);
          if (!Number.isNaN(termId)) {
            this.toggleTermLearned(termId, e);
          }
          return;
        }
        const wrapper = e.target.closest('.flashcard-wrapper');
        if (wrapper) {
          wrapper.classList.toggle('flipped');
        }
      });
      container.dataset.delegated = '1';
    }

    container.innerHTML = '';

    if (filtered.length === 0) {
      container.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 30px 0;">一致する用語が見つかりません</div>`;
      return;
    }

    const frontIsTerm = this.cardFrontMode === 'term';
    const fragment = document.createDocumentFragment();

    filtered.forEach(item => {
      const isLearned = learnedIds.has(item.id);
      const frontTitle = frontIsTerm ? item.term : item.meaning;
      const backTitle = frontIsTerm ? item.meaning : item.term;

      const wrapper = document.createElement('div');
      wrapper.className = `flashcard-wrapper ${isLearned ? 'is-learned' : ''}`;

      wrapper.innerHTML = `
        <div class="flashcard-inner">
          <div class="flashcard-face flashcard-front">
            <div class="card-top-row">
              <span class="term-chapter-badge">第${item.chapter}章</span>
              <span class="side-label">【表面】</span>
              <button type="button" class="term-learn-btn" data-term-id="${item.id}">
                ${isLearned ? '⭐️' : '☆'}
              </button>
            </div>
            <div class="card-content-area">
              <div class="${frontIsTerm ? 'card-text-term' : 'card-text-meaning'}">${escapeHtml(frontTitle)}</div>
            </div>
          </div>

          <div class="flashcard-face flashcard-back">
            <div class="card-top-row">
              <span class="term-chapter-badge">第${item.chapter}章</span>
              <span class="side-label">【裏面：答え】</span>
              <button type="button" class="term-learn-btn" data-term-id="${item.id}">
                ${isLearned ? '⭐️' : '☆'}
              </button>
            </div>
            <div class="card-content-area">
              <div class="${frontIsTerm ? 'card-text-meaning' : 'card-text-term'}">${escapeHtml(backTitle)}</div>
            </div>
          </div>
        </div>
      `;
      fragment.appendChild(wrapper);
    });

    container.appendChild(fragment);
  }

  toggleTermLearned(termId, event) {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    storage.toggleTermLearned(termId);
    this.renderTerms();
  }

  // ④ サクサク高速周回カード描画（アニメなし0ms切替）
  renderRapidCard() {
    const cardEl = document.getElementById('rapid-card');
    const badgeEl = document.getElementById('rapid-chapter-badge');
    const sideEl = document.getElementById('rapid-side-label');
    const learnBtn = document.getElementById('rapid-learn-btn');
    const textEl = document.getElementById('rapid-card-text');
    const hintEl = document.getElementById('rapid-tap-hint');
    const prevBtn = document.getElementById('btn-rapid-prev');
    const nextBtn = document.getElementById('btn-rapid-next');
    const progEl = document.getElementById('rapid-progress-text');

    if (!cardEl) return;

    if (this.rapidList.length === 0) {
      badgeEl.textContent = '-';
      sideEl.textContent = '【該当なし】';
      learnBtn.textContent = '☆';
      learnBtn.disabled = true;
      textEl.className = 'card-text-meaning';
      textEl.textContent = '条件に一致する用語が見つかりません。フィルターを変更してください。';
      hintEl.textContent = '';
      progEl.textContent = '0 / 0';
      cardEl.className = 'rapid-card';
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      return;
    }

    learnBtn.disabled = false;
    const item = this.rapidList[this.rapidIndex];
    const learnedIds = new Set(storage.getLearnedTermIds());
    const isLearned = learnedIds.has(item.id);
    const frontIsTerm = this.cardFrontMode === 'term';
    const showingTerm = this.rapidIsBack ? !frontIsTerm : frontIsTerm;

    cardEl.className = `rapid-card ${this.rapidIsBack ? 'is-back' : ''} ${isLearned ? 'is-learned' : ''}`;
    badgeEl.textContent = `第${item.chapter}章`;
    sideEl.textContent = this.rapidIsBack ? '【裏面：答え】' : '【表面】';
    learnBtn.textContent = isLearned ? '⭐️' : '☆';

    textEl.className = showingTerm ? 'card-text-term' : 'card-text-meaning';
    textEl.textContent = showingTerm ? item.term : item.meaning;

    if (this.rapidIsBack) {
      hintEl.textContent = this.tapAdvance
        ? (this.rapidIndex + 1 < this.rapidList.length ? 'タップで次の単語へ →' : '🎉 最後の単語です（タップで先頭へ）')
        : 'タップで表面に戻る';
    } else {
      hintEl.textContent = 'タップで答えを表示';
    }

    progEl.textContent = `${this.rapidIndex + 1} / ${this.rapidList.length}`;
    if (prevBtn) prevBtn.disabled = this.rapidIndex <= 0;
    if (nextBtn) nextBtn.disabled = this.rapidIndex >= this.rapidList.length - 1;
  }

  handleRapidCardTap() {
    if (this.rapidList.length === 0) return;

    if (!this.rapidIsBack) {
      this.rapidIsBack = true;
      this.renderRapidCard();
    } else if (this.tapAdvance) {
      if (this.rapidIndex + 1 < this.rapidList.length) {
        this.rapidIndex++;
        this.rapidIsBack = false;
      } else {
        this.rapidIndex = 0;
        this.rapidIsBack = false;
        this.showToast('🔄 1周完了！先頭に戻りました');
      }
      this.renderRapidCard();
      this.saveCurrentBookmark();
    } else {
      this.rapidIsBack = false;
      this.renderRapidCard();
    }
  }

  prevRapidCard() {
    if (this.rapidIndex > 0) {
      this.rapidIndex--;
      this.rapidIsBack = false;
      this.renderRapidCard();
      this.saveCurrentBookmark();
    }
  }

  nextRapidCard() {
    if (this.rapidIndex + 1 < this.rapidList.length) {
      this.rapidIndex++;
      this.rapidIsBack = false;
      this.renderRapidCard();
      this.saveCurrentBookmark();
    }
  }

  resetRapidToFirst() {
    if (this.rapidList.length === 0) return;
    this.rapidIndex = 0;
    this.rapidIsBack = false;
    this.renderRapidCard();
    this.saveCurrentBookmark();
    this.showToast('⏮ 最初の単語に戻りました');
  }

  toggleRapidTermLearned(event) {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    if (this.rapidList.length === 0) return;
    const item = this.rapidList[this.rapidIndex];
    storage.toggleTermLearned(item.id);
    // サクサク周回中はリストが飛んで位置がズレないよう、表示だけ即時更新する
    this.updateSummaryStats(this.rapidList.length);
    this.renderRapidCard();
  }

  // ⑤ 栞（しおり）の保存＆復元
  saveCurrentBookmark() {
    if (this.rapidList.length === 0) return;
    const item = this.rapidList[this.rapidIndex];
    if (!item) return;

    const { searchKeyword, chapterFilter, statusFilter } = this.getFilterValues();
    storage.saveTermsBookmark({
      termId: item.id,
      termTitle: item.term,
      index: this.rapidIndex,
      total: this.rapidList.length,
      chapterFilter,
      statusFilter,
      searchKeyword,
      cardFrontMode: this.cardFrontMode,
      updatedAt: new Date().toISOString()
    });
    this.updateBookmarkBanner();
  }

  updateBookmarkBanner() {
    const banner = document.getElementById('terms-bookmark-banner');
    const textEl = document.getElementById('terms-bookmark-text');
    if (!banner || !textEl) return;

    const bm = storage.getTermsBookmark();
    if (!bm || !bm.termId) {
      banner.classList.add('hidden');
      return;
    }

    const chText = bm.chapterFilter === 'all' ? '全章' : `第${bm.chapterFilter}章`;
    const posText = `${(bm.index || 0) + 1}/${bm.total || '?'}語目`;
    textEl.textContent = `前回の続き：${chText} (${posText})「${bm.termTitle || ''}」`;
    banner.classList.remove('hidden');
  }

  resumeBookmark() {
    const bm = storage.getTermsBookmark();
    if (!bm) {
      this.updateBookmarkBanner();
      return;
    }

    this.isRestoringBookmark = true;

    const searchInput = document.getElementById('terms-search-input');
    const chapterSelect = document.getElementById('terms-chapter-filter');
    const statusSelect = document.getElementById('terms-status-filter');

    if (searchInput) searchInput.value = bm.searchKeyword || '';
    if (chapterSelect) chapterSelect.value = bm.chapterFilter || 'all';
    if (statusSelect) statusSelect.value = bm.statusFilter || 'all';

    this.cardFrontMode = bm.cardFrontMode || 'term';
    this.viewMode = 'rapid';
    this.rapidIsBack = false;

    storage.saveTermsSettings({
      viewMode: this.viewMode,
      tapAdvance: this.tapAdvance
    });

    const filtered = this.getFilteredTerms();
    this.rapidList = filtered;

    if (filtered.length > 0) {
      const exactIdx = filtered.findIndex(t => t.id === bm.termId);
      if (exactIdx !== -1) {
        this.rapidIndex = exactIdx;
      } else {
        this.rapidIndex = Math.min(bm.index || 0, filtered.length - 1);
      }
    } else {
      this.rapidIndex = 0;
    }

    this.updateSummaryStats(filtered.length);
    this.syncControlsFromState();
    this.renderRapidCard();
    this.isRestoringBookmark = false;

    this.showToast(`🔖 ${this.rapidIndex + 1}語目から再開しました`);
  }

  dismissBookmark() {
    storage.clearTermsBookmark();
    this.updateBookmarkBanner();
    this.showToast('栞をクリアしました');
  }
}