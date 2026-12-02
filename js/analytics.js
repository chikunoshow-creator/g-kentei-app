export const analytics = {
  isAvailable() {
    return typeof window !== 'undefined' && typeof window.gtag === 'function';
  },

  trackPageView(pagePath, pageTitle) {
    if (!this.isAvailable()) return;
    window.gtag('event', 'page_view', {
      page_path: pagePath,
      page_title: pageTitle,
      page_location: window.location.origin + pagePath
    });
  },

  trackEvent(eventName, params = {}) {
    if (!this.isAvailable()) return;
    window.gtag('event', eventName, params);
  }
};
