// Site Loader - Applies admin customizations to frontend pages
(function() {
  async function loadSiteSettings() {
    try {
      const res = await fetch('/api/settings');
      if (!res.ok) return;
      const s = await res.json();

      // Logos
      if (s.headerLogo) document.querySelectorAll('.light-logo').forEach(img => { if (img.closest('.logo')) img.src = s.headerLogo; });
      if (s.headerDarkLogo) document.querySelectorAll('.dark-logo').forEach(img => { if (img.closest('.logo')) img.src = s.headerDarkLogo; });
      if (s.heroLogo) { const h = document.querySelector('.hero-logo'); if (h) h.src = s.heroLogo; }
      if (s.favicon) { const f = document.querySelector('link[rel="icon"]'); if (f) f.href = s.favicon; }

      // Nav
      if (s.navItems?.length) {
        document.querySelectorAll('.nav-links .nav-link').forEach((l, i) => { if (s.navItems[i]) { l.textContent = s.navItems[i].label; l.href = s.navItems[i].href; } });
        document.querySelectorAll('.mobile-nav a:not(.btn):not(.logo)').forEach((l, i) => { if (s.navItems[i]) { l.textContent = s.navItems[i].label; l.href = s.navItems[i].href; } });
      }

      // Hero
      if (s.heroContent) {
        const h = s.heroContent;
        const badge = document.querySelector('.hero-glass-badge span'); if (badge && h.badge) badge.textContent = h.badge;
        const thin = document.querySelector('.hero-line-thin'); if (thin && h.titleThin) thin.textContent = h.titleThin;
        const bold = document.querySelector('.hero-line-bold'); if (bold && h.titleBold) bold.textContent = h.titleBold;
        const desc = document.querySelector('.hero-desc-text'); if (desc && h.subtitle) desc.textContent = h.subtitle;
        const cta = document.querySelector('.hero-btn-primary'); if (cta) { if (h.ctaText) cta.textContent = h.ctaText; if (h.ctaLink) cta.href = h.ctaLink; }
        const ghost = document.querySelector('.hero-btn-ghost'); if (ghost) { if (h.ghostText) ghost.textContent = h.ghostText; if (h.ghostLink) ghost.href = h.ghostLink; }
        const hdrCta = document.querySelector('.header-cta-btn'); if (hdrCta && h.ctaLink) hdrCta.href = h.ctaLink;
      }

      // Features section
      if (s.features) {
        const label = document.querySelector('#features .section-label'); if (label) label.textContent = s.features.label;
        const title = document.querySelector('#features .section-title'); if (title) title.textContent = s.features.title;
        if (s.features.items) {
          const cards = document.querySelectorAll('#features .feature-card');
          s.features.items.forEach((item, i) => {
            if (cards[i]) {
              cards[i].querySelector('h3').textContent = item.title;
              cards[i].querySelector('p').textContent = item.desc;
            }
          });
        }
      }

      // Modules
      if (s.modules) {
        const label = document.querySelector('#modules .section-label'); if (label) label.textContent = s.modules.label;
        const title = document.querySelector('#modules .section-title'); if (title) title.textContent = s.modules.title;
        const desc = document.querySelector('#modules .section-desc'); if (desc) desc.textContent = s.modules.desc;
        if (s.modules.items) {
          const cards = document.querySelectorAll('#modules .module-card');
          s.modules.items.forEach((item, i) => {
            if (cards[i]) {
              cards[i].querySelector('h3').textContent = item.title;
              cards[i].querySelector('p').textContent = item.desc;
            }
          });
        }
      }

      // E-Invoicing
      if (s.eInvoicing) {
        const label = document.querySelector('#e-invoicing .section-label'); if (label) label.textContent = s.eInvoicing.label;
        const title = document.querySelector('#e-invoicing .section-title'); if (title) title.textContent = s.eInvoicing.title;
        const desc = document.querySelector('#e-invoicing .section-desc'); if (desc) desc.textContent = s.eInvoicing.desc;
      }

      // Pricing
      if (s.pricing) {
        const label = document.querySelector('#pricing .section-label'); if (label) label.textContent = s.pricing.label;
        const title = document.querySelector('#pricing .section-title'); if (title) title.textContent = s.pricing.title;
        const desc = document.querySelector('#pricing .section-desc'); if (desc) desc.textContent = s.pricing.desc;
      }

      // Testimonials
      if (s.testimonials) {
        const label = document.querySelector('#testimonials .section-label'); if (label) label.textContent = s.testimonials.label;
        const title = document.querySelector('#testimonials .section-title'); if (title) title.textContent = s.testimonials.title;
        const desc = document.querySelector('#testimonials .section-desc'); if (desc) desc.textContent = s.testimonials.desc;
      }

      // About
      if (s.aboutSection) {
        const label = document.querySelector('#about .section-label'); if (label) label.textContent = s.aboutSection.label;
        const title = document.querySelector('#about .section-title'); if (title) title.textContent = s.aboutSection.title;
        const desc = document.querySelector('#about .section-desc'); if (desc) desc.textContent = s.aboutSection.desc;
      }

      // App
      if (s.appSection) {
        const label = document.querySelector('#app .section-label'); if (label) label.textContent = s.appSection.label;
        const title = document.querySelector('#app h2'); if (title) title.textContent = s.appSection.title;
        const desc = document.querySelector('#app .section-desc'); if (desc) desc.textContent = s.appSection.desc;
      }

      // CTA
      if (s.ctaSection) {
        const title = document.querySelector('.cta-section h2'); if (title) title.textContent = s.ctaSection.title;
        const desc = document.querySelector('.cta-section p'); if (desc) desc.textContent = s.ctaSection.desc;
      }

      // Footer
      if (s.footerText) {
        const fb = document.querySelector('.footer-bottom span'); if (fb) fb.textContent = s.footerText;
        document.querySelectorAll('.footer-bottom span').forEach(sp => sp.textContent = s.footerText);
      }

      // Site title
      if (s.siteTitle) {
        const t = document.title;
        document.title = s.siteTitle + (t.includes(' - ') ? t.substring(t.indexOf(' - ')) : '');
      }
    } catch {}
  }
  loadSiteSettings();
})();
