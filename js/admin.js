let settings = {};

// Sidebar nav
document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    const section = item.dataset.section;
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    item.classList.add('active');
    document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
    document.getElementById('section-' + section).classList.remove('hidden');
    document.getElementById('pageTitle').textContent = item.textContent.trim();
  });
});

document.getElementById('menuToggle').addEventListener('click', () => {
  document.querySelector('.admin-sidebar').classList.toggle('open');
});

document.getElementById('logoutBtn').addEventListener('click', async (e) => {
  e.preventDefault();
  try {
    const response = await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (!response.ok) {
      showToast('Could not sign out. Please try again.', true);
      return;
    }
    window.location.href = 'admin.html';
  } catch {
    showToast('Could not sign out. Please try again.', true);
  }
});

document.getElementById('changePasswordForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const currentPassword = document.getElementById('currentPassword').value;
  const newPassword = document.getElementById('newPassword').value;
  const confirmPassword = document.getElementById('confirmPassword').value;
  const button = document.getElementById('changePasswordButton');

  if (newPassword !== confirmPassword) {
    showToast('The new passwords do not match.', true);
    return;
  }

  button.disabled = true;
  try {
    const response = await fetch('/api/admin/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await response.json();
    if (!response.ok) {
      showToast(data.error || 'Password update failed.', true);
      return;
    }

    document.getElementById('changePasswordForm').reset();
    showToast('Password updated. Other sessions have been signed out.');
  } catch {
    showToast('Password update failed. Please try again.', true);
  } finally {
    button.disabled = false;
  }
});

async function initializeAdmin() {
  try {
    const response = await fetch('/api/admin/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Admin session is not valid.');
    document.body.classList.remove('admin-auth-pending');
    await loadSettings();
  } catch {
    window.location.replace('admin.html');
  }
}

// Load
async function loadSettings() {
  try {
    const res = await fetch('/api/settings', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load settings.');
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('The settings response is invalid.');
    }
    settings = data;
    applySettings();
  } catch (error) {
    showToast(error.message || 'Failed to load settings.', true);
  }
}

function applySettings() {
  document.getElementById('siteTitle').value = settings.siteTitle || '';
  document.getElementById('siteDescription').value = settings.siteDescription || '';
  document.getElementById('footerText').value = settings.footerText || '';

  if (settings.heroContent) {
    const h = settings.heroContent;
    document.getElementById('heroBadge').value = h.badge || '';
    document.getElementById('heroTitleThin').value = h.titleThin || '';
    document.getElementById('heroTitleBold').value = h.titleBold || '';
    document.getElementById('heroSubtitle').value = h.subtitle || '';
    document.getElementById('heroCtaText').value = h.ctaText || '';
    document.getElementById('heroCtaLink').value = h.ctaLink || '';
    document.getElementById('heroGhostText').value = h.ghostText || '';
    document.getElementById('heroGhostLink').value = h.ghostLink || '';
  }

  if (settings.headerLogo) document.querySelector('#headerLogoPreview img').src = settings.headerLogo;
  if (settings.headerDarkLogo) document.querySelector('#headerDarkLogoPreview img').src = settings.headerDarkLogo;
  if (settings.heroLogo) document.querySelector('#heroLogoPreview img').src = settings.heroLogo;

  if (settings.features) {
    document.getElementById('featuresLabel').value = settings.features.label || '';
    document.getElementById('featuresTitle').value = settings.features.title || '';
  }
  if (settings.modules) {
    document.getElementById('modulesLabel').value = settings.modules.label || '';
    document.getElementById('modulesTitle').value = settings.modules.title || '';
    document.getElementById('modulesDesc').value = settings.modules.desc || '';
  }
  if (settings.pricing) {
    document.getElementById('pricingLabel').value = settings.pricing.label || '';
    document.getElementById('pricingTitle').value = settings.pricing.title || '';
    document.getElementById('pricingDesc').value = settings.pricing.desc || '';
  }
  if (settings.testimonials) {
    document.getElementById('testimonialsLabel').value = settings.testimonials.label || '';
    document.getElementById('testimonialsTitle').value = settings.testimonials.title || '';
    document.getElementById('testimonialsDesc').value = settings.testimonials.desc || '';
  }
  if (settings.aboutSection) {
    document.getElementById('aboutLabel').value = settings.aboutSection.label || '';
    document.getElementById('aboutTitle').value = settings.aboutSection.title || '';
    document.getElementById('aboutDesc').value = settings.aboutSection.desc || '';
    document.getElementById('aboutStats').value = JSON.stringify(settings.aboutSection.stats || [], null, 2);
  }
  if (settings.appSection) {
    document.getElementById('appLabel').value = settings.appSection.label || '';
    document.getElementById('appTitle').value = settings.appSection.title || '';
    document.getElementById('appDesc').value = settings.appSection.desc || '';
    document.getElementById('appFeatures').value = (settings.appSection.features || []).join('\n');
    document.getElementById('appStats').value = JSON.stringify(settings.appSection.stats || [], null, 2);
  }
  if (settings.ctaSection) {
    document.getElementById('ctaTitle').value = settings.ctaSection.title || '';
    document.getElementById('ctaDesc').value = settings.ctaSection.desc || '';
  }

  renderFeatures();
  renderModules();
  renderPricing();
  renderTestimonials();
  renderMenuItems();
}

// ===== GENERAL =====
async function saveGeneral() {
  settings.siteTitle = document.getElementById('siteTitle').value;
  settings.siteDescription = document.getElementById('siteDescription').value;
  if (!await saveSettings()) return;
  showToast('General settings saved');
}

// ===== LOGOS =====
async function uploadLogo(key) {
  const inputMap = { headerLogo: 'headerLogoInput', headerDarkLogo: 'headerDarkLogoInput', heroLogo: 'heroLogoInput', favicon: 'faviconInput' };
  const previewMap = { headerLogo: 'headerLogoPreview', headerDarkLogo: 'headerDarkLogoPreview', heroLogo: 'heroLogoPreview', favicon: 'faviconPreview' };
  const input = document.getElementById(inputMap[key]);
  if (!input.files.length) { showToast('Choose a file first', true); return; }
  const formData = new FormData();
  formData.append('file', input.files[0]);
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData,
    });
    const data = await res.json();
    if (res.ok && data.success) {
      settings[key] = data.path;
      document.querySelector('#' + previewMap[key] + ' img').src = data.path + '?t=' + Date.now();
      if (!await saveSettings()) return;
      showToast('Logo uploaded');
    } else showToast(data.error || 'Upload failed.', true);
  } catch { showToast('Upload failed. Please try again.', true); }
}

// ===== MENU =====
function renderMenuItems() {
  const list = document.getElementById('menuList');
  const items = settings.navItems || [];
  list.innerHTML = items.map((item, i) => `
    <div class="item-row"><div class="item-info"><div class="item-label">${esc(item.label)}</div><div class="item-href">${esc(item.href)}</div></div>
    <div class="item-actions"><button class="btn-icon" onclick="editMenuItem(${i})" title="Edit"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button><button class="btn-icon" onclick="deleteMenuItem(${i})" title="Delete" style="border-color:#7f1d1d;color:#ef4444;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div></div>
  `).join('');
}
async function addMenuItem() {
  const label = document.getElementById('newMenuLabel').value.trim();
  const href = document.getElementById('newMenuHref').value.trim();
  if (!label || !href) { showToast('Fill both fields', true); return; }
  if (!settings.navItems) settings.navItems = [];
  settings.navItems.push({ label, href });
  if (!await saveSettings()) return;
  document.getElementById('newMenuLabel').value = '';
  document.getElementById('newMenuHref').value = '';
  renderMenuItems();
  showToast('Menu item added');
}
function editMenuItem(i) {
  const item = settings.navItems[i];
  showModal('Edit Menu Item', `
    <div class="form-group"><label>Label</label><input type="text" id="editLabel" value="${esc(item.label)}"></div>
    <div class="form-group"><label>Link</label><input type="text" id="editHref" value="${esc(item.href)}"></div>
  `, async () => {
    settings.navItems[i].label = document.getElementById('editLabel').value;
    settings.navItems[i].href = document.getElementById('editHref').value;
    if (!await saveSettings()) return false;
    renderMenuItems();
    showToast('Menu updated');
  });
}
async function deleteMenuItem(i) {
  if (!confirm('Delete this menu item?')) return;
  settings.navItems.splice(i, 1);
  if (!await saveSettings()) return;
  renderMenuItems();
  showToast('Menu item deleted');
}

// ===== HERO =====
async function saveHero() {
  settings.heroContent = {
    badge: document.getElementById('heroBadge').value,
    titleThin: document.getElementById('heroTitleThin').value,
    titleBold: document.getElementById('heroTitleBold').value,
    subtitle: document.getElementById('heroSubtitle').value,
    ctaText: document.getElementById('heroCtaText').value,
    ctaLink: document.getElementById('heroCtaLink').value,
    ghostText: document.getElementById('heroGhostText').value,
    ghostLink: document.getElementById('heroGhostLink').value,
  };
  if (!await saveSettings()) return;
  showToast('Hero section saved');
}

// ===== FEATURES =====
function renderFeatures() {
  const list = document.getElementById('featuresList');
  const items = settings.features?.items || [];
  list.innerHTML = items.map((item, i) => `
    <div class="item-row"><div class="item-info"><div class="item-label">${esc(item.title)}</div><div class="item-href">${esc(item.desc)}</div></div>
    <div class="item-actions"><button class="btn-icon" onclick="editFeature(${i})" title="Edit"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button><button class="btn-icon" onclick="deleteFeature(${i})" title="Delete" style="border-color:#7f1d1d;color:#ef4444;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div></div>
  `).join('');
}
async function saveFeaturesHeader() {
  if (!settings.features) settings.features = { items: [] };
  settings.features.label = document.getElementById('featuresLabel').value;
  settings.features.title = document.getElementById('featuresTitle').value;
  if (!await saveSettings()) return;
  showToast('Features header saved');
}
async function addFeature() {
  const title = document.getElementById('newFeatureTitle').value.trim();
  const desc = document.getElementById('newFeatureDesc').value.trim();
  const color = document.getElementById('newFeatureColor').value;
  if (!title) { showToast('Title required', true); return; }
  if (!settings.features) settings.features = { items: [] };
  if (!settings.features.items) settings.features.items = [];
  settings.features.items.push({ title, desc, color });
  if (!await saveSettings()) return;
  document.getElementById('newFeatureTitle').value = '';
  document.getElementById('newFeatureDesc').value = '';
  renderFeatures();
  showToast('Feature added');
}
function editFeature(i) {
  const item = settings.features.items[i];
  showModal('Edit Feature', `
    <div class="form-group"><label>Title</label><input type="text" id="editFTitle" value="${esc(item.title)}"></div>
    <div class="form-group"><label>Description</label><textarea id="editFDesc" rows="2">${esc(item.desc)}</textarea></div>
    <div class="form-group"><label>Color</label><select id="editFColor"><option value="green" ${item.color==='green'?'selected':''}>Green</option><option value="blue" ${item.color==='blue'?'selected':''}>Blue</option><option value="purple" ${item.color==='purple'?'selected':''}>Purple</option><option value="orange" ${item.color==='orange'?'selected':''}>Orange</option><option value="pink" ${item.color==='pink'?'selected':''}>Pink</option><option value="teal" ${item.color==='teal'?'selected':''}>Teal</option></select></div>
  `, async () => {
    settings.features.items[i] = { title: document.getElementById('editFTitle').value, desc: document.getElementById('editFDesc').value, color: document.getElementById('editFColor').value };
    if (!await saveSettings()) return false;
    renderFeatures();
    showToast('Feature updated');
  });
}
async function deleteFeature(i) {
  if (!confirm('Delete this feature?')) return;
  settings.features.items.splice(i, 1);
  if (!await saveSettings()) return;
  renderFeatures();
  showToast('Feature deleted');
}

// ===== MODULES =====
function renderModules() {
  const list = document.getElementById('modulesList');
  const items = settings.modules?.items || [];
  list.innerHTML = items.map((item, i) => `
    <div class="item-row"><div class="item-info"><div class="item-label">${esc(item.title)}</div><div class="item-href">${esc(item.desc)}</div></div>
    <div class="item-actions"><button class="btn-icon" onclick="editModule(${i})" title="Edit"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button><button class="btn-icon" onclick="deleteModule(${i})" title="Delete" style="border-color:#7f1d1d;color:#ef4444;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div></div>
  `).join('');
}
async function saveModulesHeader() {
  if (!settings.modules) settings.modules = { items: [] };
  settings.modules.label = document.getElementById('modulesLabel').value;
  settings.modules.title = document.getElementById('modulesTitle').value;
  settings.modules.desc = document.getElementById('modulesDesc').value;
  if (!await saveSettings()) return;
  showToast('Modules header saved');
}
async function addModule() {
  const title = document.getElementById('newModuleTitle').value.trim();
  const desc = document.getElementById('newModuleDesc').value.trim();
  if (!title) { showToast('Title required', true); return; }
  if (!settings.modules) settings.modules = { items: [] };
  if (!settings.modules.items) settings.modules.items = [];
  settings.modules.items.push({ title, desc });
  if (!await saveSettings()) return;
  document.getElementById('newModuleTitle').value = '';
  document.getElementById('newModuleDesc').value = '';
  renderModules();
  showToast('Module added');
}
function editModule(i) {
  const item = settings.modules.items[i];
  showModal('Edit Module', `
    <div class="form-group"><label>Title</label><input type="text" id="editMTitle" value="${esc(item.title)}"></div>
    <div class="form-group"><label>Description</label><textarea id="editMDesc" rows="2">${esc(item.desc)}</textarea></div>
  `, async () => {
    settings.modules.items[i] = { title: document.getElementById('editMTitle').value, desc: document.getElementById('editMDesc').value };
    if (!await saveSettings()) return false;
    renderModules();
    showToast('Module updated');
  });
}
async function deleteModule(i) {
  if (!confirm('Delete this module?')) return;
  settings.modules.items.splice(i, 1);
  if (!await saveSettings()) return;
  renderModules();
  showToast('Module deleted');
}

// ===== PRICING =====
function renderPricing() {
  const list = document.getElementById('pricingList');
  const items = settings.pricing?.plans || [];
  list.innerHTML = items.map((item, i) => `
    <div class="item-row"><div class="item-info"><div class="item-label">${esc(item.title)} — ${esc(item.price)}</div><div class="item-href">${esc(item.period)}${item.featured ? ' ⭐ Featured' : ''}</div></div>
    <div class="item-actions"><button class="btn-icon" onclick="editPlan(${i})" title="Edit"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button><button class="btn-icon" onclick="deletePlan(${i})" title="Delete" style="border-color:#7f1d1d;color:#ef4444;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div></div>
  `).join('');
}
async function savePricingHeader() {
  if (!settings.pricing) settings.pricing = { plans: [] };
  settings.pricing.label = document.getElementById('pricingLabel').value;
  settings.pricing.title = document.getElementById('pricingTitle').value;
  settings.pricing.desc = document.getElementById('pricingDesc').value;
  if (!await saveSettings()) return;
  showToast('Pricing header saved');
}
async function addPricingPlan() {
  const title = document.getElementById('newPlanTitle').value.trim();
  const price = document.getElementById('newPlanPrice').value.trim();
  if (!title || !price) { showToast('Title and price required', true); return; }
  if (!settings.pricing) settings.pricing = { plans: [] };
  if (!settings.pricing.plans) settings.pricing.plans = [];
  settings.pricing.plans.push({
    title, desc: document.getElementById('newPlanDesc').value,
    price, period: document.getElementById('newPlanPeriod').value,
    btnText: document.getElementById('newPlanBtnText').value,
    btnLink: document.getElementById('newPlanBtnLink').value,
    badge: document.getElementById('newPlanBadge').value || undefined,
    featured: document.getElementById('newPlanFeatured').value === 'true',
    features: document.getElementById('newPlanFeatures').value.split('\n').filter(f => f.trim()),
  });
  if (!await saveSettings()) return;
  ['newPlanTitle','newPlanDesc','newPlanPrice','newPlanPeriod','newPlanBtnText','newPlanBtnLink','newPlanBadge','newPlanFeatures'].forEach(id => document.getElementById(id).value = '');
  renderPricing();
  showToast('Plan added');
}
function editPlan(i) {
  const p = settings.pricing.plans[i];
  showModal('Edit Plan', `
    <div class="form-group"><label>Title</label><input type="text" id="editPTitle" value="${esc(p.title)}"></div>
    <div class="form-group"><label>Description</label><input type="text" id="editPDesc" value="${esc(p.desc)}"></div>
    <div class="form-row"><div class="form-group"><label>Price</label><input type="text" id="editPPrice" value="${esc(p.price)}"></div><div class="form-group"><label>Period</label><input type="text" id="editPPeriod" value="${esc(p.period)}"></div></div>
    <div class="form-row"><div class="form-group"><label>Button Text</label><input type="text" id="editPBtnText" value="${esc(p.btnText)}"></div><div class="form-group"><label>Button Link</label><input type="text" id="editPBtnLink" value="${esc(p.btnLink)}"></div></div>
    <div class="form-group"><label>Features (one per line)</label><textarea id="editPFeatures" rows="3">${(p.features||[]).join('\n')}</textarea></div>
    <div class="form-row"><div class="form-group"><label>Badge</label><input type="text" id="editPBadge" value="${esc(p.badge||'')}"></div><div class="form-group"><label>Featured</label><select id="editPFeatured"><option value="true" ${p.featured?'selected':''}>Yes</option><option value="false" ${!p.featured?'selected':''}>No</option></select></div></div>
  `, async () => {
    settings.pricing.plans[i] = {
      title: document.getElementById('editPTitle').value, desc: document.getElementById('editPDesc').value,
      price: document.getElementById('editPPrice').value, period: document.getElementById('editPPeriod').value,
      btnText: document.getElementById('editPBtnText').value, btnLink: document.getElementById('editPBtnLink').value,
      badge: document.getElementById('editPBadge').value || undefined,
      featured: document.getElementById('editPFeatured').value === 'true',
      features: document.getElementById('editPFeatures').value.split('\n').filter(f => f.trim()),
    };
    if (!await saveSettings()) return false;
    renderPricing();
    showToast('Plan updated');
  });
}
async function deletePlan(i) {
  if (!confirm('Delete this plan?')) return;
  settings.pricing.plans.splice(i, 1);
  if (!await saveSettings()) return;
  renderPricing();
  showToast('Plan deleted');
}

// ===== TESTIMONIALS =====
function renderTestimonials() {
  const list = document.getElementById('testimonialsList');
  const items = settings.testimonials?.items || [];
  list.innerHTML = items.map((item, i) => `
    <div class="item-row"><div class="item-info"><div class="item-label">${esc(item.name)} — ${esc(item.role)}</div><div class="item-href">${esc(item.text).substring(0, 80)}...</div></div>
    <div class="item-actions"><button class="btn-icon" onclick="editTestimonial(${i})" title="Edit"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></button><button class="btn-icon" onclick="deleteTestimonial(${i})" title="Delete" style="border-color:#7f1d1d;color:#ef4444;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button></div></div>
  `).join('');
}
async function saveTestimonialsHeader() {
  if (!settings.testimonials) settings.testimonials = { items: [] };
  settings.testimonials.label = document.getElementById('testimonialsLabel').value;
  settings.testimonials.title = document.getElementById('testimonialsTitle').value;
  settings.testimonials.desc = document.getElementById('testimonialsDesc').value;
  if (!await saveSettings()) return;
  showToast('Testimonials header saved');
}
async function addTestimonial() {
  const text = document.getElementById('newTestimonialText').value.trim();
  const name = document.getElementById('newTestimonialName').value.trim();
  const role = document.getElementById('newTestimonialRole').value.trim();
  if (!text || !name) { showToast('Text and name required', true); return; }
  if (!settings.testimonials) settings.testimonials = { items: [] };
  if (!settings.testimonials.items) settings.testimonials.items = [];
  settings.testimonials.items.push({ text, name, role });
  if (!await saveSettings()) return;
  document.getElementById('newTestimonialText').value = '';
  document.getElementById('newTestimonialName').value = '';
  document.getElementById('newTestimonialRole').value = '';
  renderTestimonials();
  showToast('Testimonial added');
}
function editTestimonial(i) {
  const item = settings.testimonials.items[i];
  showModal('Edit Testimonial', `
    <div class="form-group"><label>Review Text</label><textarea id="editTText" rows="3">${esc(item.text)}</textarea></div>
    <div class="form-row"><div class="form-group"><label>Name</label><input type="text" id="editTName" value="${esc(item.name)}"></div><div class="form-group"><label>Role</label><input type="text" id="editTRole" value="${esc(item.role)}"></div></div>
  `, async () => {
    settings.testimonials.items[i] = { text: document.getElementById('editTText').value, name: document.getElementById('editTName').value, role: document.getElementById('editTRole').value };
    if (!await saveSettings()) return false;
    renderTestimonials();
    showToast('Testimonial updated');
  });
}
async function deleteTestimonial(i) {
  if (!confirm('Delete this testimonial?')) return;
  settings.testimonials.items.splice(i, 1);
  if (!await saveSettings()) return;
  renderTestimonials();
  showToast('Testimonial deleted');
}

// ===== ABOUT =====
async function saveAbout() {
  settings.aboutSection = {
    label: document.getElementById('aboutLabel').value,
    title: document.getElementById('aboutTitle').value,
    desc: document.getElementById('aboutDesc').value,
    stats: JSON.parse(document.getElementById('aboutStats').value || '[]'),
  };
  if (!await saveSettings()) return;
  showToast('About section saved');
}

// ===== APP =====
async function saveApp() {
  settings.appSection = {
    label: document.getElementById('appLabel').value,
    title: document.getElementById('appTitle').value,
    desc: document.getElementById('appDesc').value,
    features: document.getElementById('appFeatures').value.split('\n').filter(f => f.trim()),
    stats: JSON.parse(document.getElementById('appStats').value || '[]'),
  };
  if (!await saveSettings()) return;
  showToast('App section saved');
}

// ===== CTA =====
async function saveCta() {
  settings.ctaSection = {
    title: document.getElementById('ctaTitle').value,
    desc: document.getElementById('ctaDesc').value,
  };
  if (!await saveSettings()) return;
  showToast('CTA section saved');
}

// ===== FOOTER =====
async function saveFooter() {
  settings.footerText = document.getElementById('footerText').value;
  if (!await saveSettings()) return;
  showToast('Footer saved');
}

// ===== UTILS =====
async function saveSettings() {
  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      showToast(data.error || 'Save failed.', true);
      return false;
    }
    settings = data.settings;
    return true;
  } catch {
    showToast('Save failed. Please try again.', true);
    return false;
  }
}

function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.className = 'toast hidden', 3000);
}

function esc(str) { const d = document.createElement('div'); d.textContent = str || ''; return d.innerHTML; }

function showModal(title, bodyHtml, onSave) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal"><h3>${title}</h3>${bodyHtml}<div class="modal-actions"><button class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button><button class="btn btn-primary" id="modalSaveBtn">Save</button></div></div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#modalSaveBtn').addEventListener('click', async () => {
    if (await onSave() !== false) overlay.remove();
  });
}

initializeAdmin();
