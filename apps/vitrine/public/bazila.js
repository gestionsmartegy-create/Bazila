let timer;
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.style.display = 'block';
  clearTimeout(timer);
  timer = setTimeout(() => (el.style.display = 'none'), 6000);
}
function storeInfo() {
  toast('Les liens officiels App Store et Google Play seront activés à la publication.');
}
// L'administration réelle vit sur son propre sous-domaine : les anciens liens de l'aperçu y mènent.
const ADMIN_URL = 'https://admin.bazila.sn';
const LEGACY_ADMIN_PAGES = ['login', 'admin', 'editor', 'settings', 'requests'];
function route(event) {
  let id = location.hash.slice(1) || 'home';
  if (LEGACY_ADMIN_PAGES.includes(id)) {
    location.replace(ADMIN_URL);
    return;
  }
  const sectionIds = ['profiles', 'how', 'download', 'app-tour', 'headline'];
  const isSection = sectionIds.includes(id);
  if (!document.getElementById(id)) id = 'home';
  document
    .querySelectorAll('.page')
    .forEach((page) => page.classList.toggle('active', page.id === (isSection ? 'home' : id)));
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    if (isSection) target.scrollIntoView({ behavior: 'auto' });
    else window.scrollTo(0, 0);
    if (event) {
      const heading = target.matches('h1,h2') ? target : target.querySelector('h1,h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
  });
}
window.addEventListener('hashchange', route);
route();

const tour = document.querySelector('.app-tour');
function selectProfile(profile) {
  document
    .querySelectorAll('[data-profile]')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.profile === profile)),
    );
  document
    .querySelectorAll('[data-panel]')
    .forEach((panel) => panel.classList.toggle('selected', panel.dataset.panel === profile));
}
if (tour) {
  tour.classList.add('enhanced');
  selectProfile('producer');
  document
    .querySelectorAll('[data-profile]')
    .forEach((button) =>
      button.addEventListener('click', () => selectProfile(button.dataset.profile)),
    );
  document
    .querySelectorAll('[data-show-profile]')
    .forEach((link) =>
      link.addEventListener('click', () => selectProfile(link.dataset.showProfile)),
    );
}

const screenDialog = document.querySelector('.screen-dialog');
const previewImage = document.getElementById('screen-dialog-image');
document.querySelectorAll('.screen-zoom').forEach((button) => {
  button.addEventListener('click', () => {
    const image = button.querySelector('img');
    previewImage.src = image.src;
    previewImage.alt = image.alt;
    screenDialog.showModal();
  });
});
document.querySelector('[data-close-screen]').addEventListener('click', () => screenDialog.close());
// Navigation stays usable with touch, keyboard and reduced motion.
const menuToggle = document.querySelector('.menu-toggle');
const siteNavigation = document.getElementById('site-navigation');
function closeMenu(returnFocus = false) {
  siteNavigation.classList.remove('menu-open');
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.setAttribute('aria-label', 'Ouvrir la navigation');
  if (returnFocus) menuToggle.focus();
}
menuToggle.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') !== 'true';
  menuToggle.setAttribute('aria-expanded', String(open));
  siteNavigation.classList.toggle('menu-open', open);
});
siteNavigation.addEventListener('click', (event) => {
  if (event.target.closest('a')) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true')
    closeMenu(true);
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('nav')) closeMenu();
});
window.addEventListener('hashchange', () => closeMenu());
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
if (!motionPreference.matches && 'IntersectionObserver' in window) {
  const reveals = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          reveals.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08 },
  );
  document
    .querySelectorAll(
      '.people-intro,.people-grid article,.tour-top,.start-list li,.questions,.download-section',
    )
    .forEach((element) => {
      element.classList.add('reveal');
      reveals.observe(element);
    });
  motionPreference.addEventListener('change', (event) => {
    if (event.matches) {
      document.querySelectorAll('.reveal').forEach((element) => element.classList.add('in-view'));
      reveals.disconnect();
    }
  });
}

function updateNavigation() {
  const hash = location.hash || '#home';
  siteNavigation.querySelectorAll('a').forEach((link) => {
    if (link.getAttribute('href') === hash) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('hashchange', updateNavigation);
updateNavigation();

const initialHash = location.hash;
document.fonts.ready.then(() => {
  if (
    location.hash === initialHash &&
    ['#profiles', '#how', '#download', '#app-tour', '#headline'].includes(initialHash)
  )
    route();
});
menuToggle.addEventListener('click', () =>
  menuToggle.setAttribute(
    'aria-label',
    menuToggle.getAttribute('aria-expanded') === 'true'
      ? 'Fermer la navigation'
      : 'Ouvrir la navigation',
  ),
);
window.addEventListener('hashchange', () =>
  menuToggle.setAttribute('aria-label', 'Ouvrir la navigation'),
);
