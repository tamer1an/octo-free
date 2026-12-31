import { createRoot, Root } from 'react-dom/client';
import Sidebar from '../components/Sidebar';
import { parseRepoFromPathname } from '../adapters/github1s';

const ROOT_ID = 'octo-free-root';

let reactRoot: Root | null = null;
let lastHref = '';

function mountOrUpdateSidebar() {
  const repoInfo = parseRepoFromPathname(window.location.pathname);

  if (!repoInfo) {
    if (reactRoot) {
      reactRoot.unmount();
      reactRoot = null;
    }
    document.getElementById(ROOT_ID)?.remove();
    lastHref = window.location.href;
    return;
  }

  let container = document.getElementById(ROOT_ID);
  if (!container) {
    container = document.createElement('div');
    container.id = ROOT_ID;
    container.style.position = 'fixed';
    container.style.top = '0';
    container.style.left = '0';
    container.style.zIndex = '9999';
    container.style.pointerEvents = 'none';
    document.body.appendChild(container);
    reactRoot = createRoot(container);
  } else if (!reactRoot) {
    reactRoot = createRoot(container);
  }

  lastHref = window.location.href;
  reactRoot.render(
    <Sidebar
      key={`${repoInfo.owner}/${repoInfo.repo}`}
      owner={repoInfo.owner}
      repo={repoInfo.repo}
      location={{
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
      }}
    />
  );
}

function syncIfLocationChanged() {
  if (window.location.href !== lastHref) {
    mountOrUpdateSidebar();
  }
}

function initNavigationSync() {
  mountOrUpdateSidebar();

  document.addEventListener('turbo:load', mountOrUpdateSidebar);
  document.addEventListener('turbo:render', syncIfLocationChanged);
  document.addEventListener('pjax:end', mountOrUpdateSidebar);
  window.addEventListener('popstate', mountOrUpdateSidebar);
  window.addEventListener('hashchange', mountOrUpdateSidebar);

  // Chrome's Navigation API fires for page-world history.pushState/replaceState (e.g. line selections).
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  nav?.addEventListener?.('currententrychange', syncIfLocationChanged);

  // Fallback for browsers without Navigation API (e.g. Firefox): check after user interaction settles.
  const scheduleCheck = () => {
    setTimeout(syncIfLocationChanged, 0);
  };
  document.addEventListener('mouseup', scheduleCheck, true);
  document.addEventListener('keyup', scheduleCheck, true);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initNavigationSync);
} else {
  initNavigationSync();
}
