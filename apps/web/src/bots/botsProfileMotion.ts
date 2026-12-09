/**
 * Phone profile sheet motion on live elements: iOS Safari offsets named view-transition groups
 * from their elements, so snapshot morphs made the header buttons jump. The sheet scales about
 * the point that lands its avatar on the header avatar and clips inward into a soft gray circle.
 */

const SPRING = "cubic-bezier(0.34, 1.3, 0.64, 1)";
const FALLBACK_SCALE = 0.42;
const DEFAULT_CIRCLE_RADIUS = 68;

const openAnimations = new WeakMap<HTMLElement, Animation[]>();
const closingPromises = new WeakMap<HTMLElement, Promise<void>>();

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function headerChrome(screen: HTMLElement) {
  return [
    ...screen.querySelectorAll<HTMLElement>(
      '[data-bots-motion="header-lead"], [data-bots-motion="header-trail"]',
    ),
  ];
}

function collapseColors(card: HTMLElement) {
  const isDark = document.documentElement.classList.contains("dark");
  const restBg =
    getComputedStyle(card).backgroundColor || (isDark ? "rgb(28, 28, 28)" : "rgb(255, 255, 255)");
  // Matches the dark charcoal chat canvas (#141414) so the collapsing circle melts into it.
  const discBg = isDark ? "rgb(20, 20, 20)" : "rgb(246, 246, 245)";
  return { restBg, discBg };
}

function buildCircleClip(box: DOMRect, centerX: number, centerY: number, radius: number) {
  const top = Math.max(0, centerY - box.top - radius);
  const bottom = Math.max(0, box.bottom - (centerY + radius));
  const left = Math.max(0, centerX - box.left - radius);
  const right = Math.max(0, box.right - (centerX + radius));
  const midTop = Math.round(top * 0.45);
  const midBottom = Math.round(bottom * 0.55);
  const midLeft = Math.round(left * 0.5);
  const midRight = Math.round(right * 0.5);
  return {
    full: "inset(0px 0px 0px 0px round 0px)",
    mid: `inset(${midTop}px ${midRight}px ${midBottom}px ${midLeft}px round 92px)`,
    circle: `inset(${Math.round(top)}px ${Math.round(right)}px ${Math.round(bottom)}px ${Math.round(left)}px round ${Math.round(radius)}px)`,
  };
}

// Scale, origin, and circular clip-path that land the sheet's avatar cleanly on the header avatar.
function collapseGeometry(screen: HTMLElement, card: HTMLElement) {
  const header = screen
    .querySelector('[data-bots-motion="header-avatar"] svg')
    ?.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  if (!header || box.width === 0 || box.height === 0) return null;
  const headerCenterX = header.left + header.width / 2;
  const headerCenterY = header.top + header.height / 2;

  if (card.scrollTop > 4) {
    return {
      scale: FALLBACK_SCALE,
      origin: `${headerCenterX - box.left}px ${headerCenterY - box.top}px`,
      clip: buildCircleClip(box, headerCenterX, headerCenterY, DEFAULT_CIRCLE_RADIUS),
    };
  }

  const avatar = card
    .querySelector('[data-bots-motion="profile-avatar"] svg')
    ?.getBoundingClientRect();
  if (!avatar || avatar.width === 0) {
    return {
      scale: FALLBACK_SCALE,
      origin: `${headerCenterX - box.left}px ${headerCenterY - box.top}px`,
      clip: buildCircleClip(box, headerCenterX, headerCenterY, DEFAULT_CIRCLE_RADIUS),
    };
  }
  const scale = header.width / avatar.width;
  if (scale >= 0.95) return null;
  const avatarCenterX = avatar.left + avatar.width / 2;
  const avatarCenterY = avatar.top + avatar.height / 2;
  const origin = (target: number, source: number) => (target - scale * source) / (1 - scale);
  const x = origin(headerCenterX, avatarCenterX) - box.left;
  const y = origin(headerCenterY, avatarCenterY) - box.top;
  const radius = Math.max(DEFAULT_CIRCLE_RADIUS, avatar.width * 0.62);
  return {
    scale,
    origin: `${x}px ${y}px`,
    clip: buildCircleClip(box, avatarCenterX, avatarCenterY, radius),
  };
}

// Elements inside the profile card that dissolve out so the collapsing gray circle stays clean.
function collapsibleContent(card: HTMLElement): HTMLElement[] {
  const avatarBlock = card.querySelector<HTMLElement>('[data-bots-motion="profile-avatar"]');
  if (avatarBlock === null) return [];
  const targets: HTMLElement[] = [];
  for (const child of Array.from(avatarBlock.children)) {
    if (child instanceof HTMLElement && !child.querySelector("svg")) {
      targets.push(child);
    }
  }
  let sibling = avatarBlock.nextElementSibling;
  while (sibling !== null) {
    if (sibling instanceof HTMLElement) targets.push(sibling);
    sibling = sibling.nextElementSibling;
  }
  return targets;
}

function cancelOpenAnimations(card: HTMLElement) {
  const animations = openAnimations.get(card);
  if (animations === undefined) return;
  for (const animation of animations) animation.cancel();
  openAnimations.delete(card);
}

export function animateProfileOpen(card: HTMLElement | null) {
  if (card === null || openAnimations.has(card)) return;
  const screen = card.closest<HTMLElement>('[data-bots-motion="profile-screen"]');
  if (screen === null || reducedMotion()) return;
  const geometry = collapseGeometry(screen, card);
  if (geometry === null) return;
  const { restBg, discBg } = collapseColors(card);

  const tracked: Animation[] = [];
  card.style.transformOrigin = geometry.origin;
  card.animate(
    [
      {
        transform: `scale(${geometry.scale})`,
        opacity: 0,
        clipPath: geometry.clip.circle,
        backgroundColor: discBg,
      },
      {
        opacity: 1,
        clipPath: geometry.clip.mid,
        backgroundColor: restBg,
        offset: 0.34,
      },
      {
        transform: "scale(1)",
        opacity: 1,
        clipPath: geometry.clip.full,
        backgroundColor: restBg,
      },
    ],
    { duration: 460, easing: SPRING },
  );
  for (const element of collapsibleContent(card)) {
    element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 240,
      delay: 90,
      easing: "ease-out",
      fill: "backwards",
    });
  }
  for (const element of headerChrome(screen)) {
    tracked.push(
      element.animate(
        [
          { opacity: 1, filter: "blur(0px)" },
          { opacity: 0, filter: "blur(6px)" },
        ],
        {
          duration: 180,
          easing: "ease-out",
          fill: "forwards",
        },
      ),
    );
  }
  const headerTitle = screen.querySelector<HTMLElement>('[data-bots-motion="header-title"]');
  if (headerTitle !== null) {
    tracked.push(
      headerTitle.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 120,
        easing: "ease-out",
        fill: "forwards",
      }),
    );
  }
  const headerAvatar = screen.querySelector<HTMLElement>('[data-bots-motion="header-avatar"] svg');
  if (headerAvatar !== null) {
    tracked.push(
      headerAvatar.animate([{ opacity: 0 }, { opacity: 0 }], {
        duration: 1,
        fill: "forwards",
      }),
    );
  }
  openAnimations.set(card, tracked);
}

/** Restores chat header chrome if the profile sheet unmounts without running close (e.g. swipe back). */
export function cleanupProfileMotion(card: HTMLElement | null) {
  if (card === null) return;
  cancelOpenAnimations(card);
  closingPromises.delete(card);
}

/** Folds the sheet into a soft gray circle over the header avatar; resolves when chat is revealed. */
export function animateProfileClose(card: HTMLElement | null): Promise<void> {
  if (card === null) return Promise.resolve();
  const existing = closingPromises.get(card);
  if (existing !== undefined) return existing;

  const screen = card.closest<HTMLElement>('[data-bots-motion="profile-screen"]');
  cancelOpenAnimations(card);
  if (screen === null || reducedMotion()) return Promise.resolve();
  const geometry = collapseGeometry(screen, card);
  if (geometry === null) return Promise.resolve();
  const { restBg, discBg } = collapseColors(card);

  const run = (async () => {
    card.querySelector<HTMLElement>(".bots-main-badge")?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 90,
      fill: "forwards",
    });
    for (const element of collapsibleContent(card)) {
      element.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 160,
        easing: "ease-out",
        fill: "forwards",
      });
    }
    screen.querySelector<HTMLElement>('[data-bots-motion="profile-close"]')?.animate(
      [
        { opacity: 1, filter: "blur(0px)" },
        { opacity: 0, filter: "blur(6px)" },
      ],
      {
        duration: 180,
        delay: 70,
        easing: "ease-out",
        fill: "forwards",
      },
    );
    for (const element of headerChrome(screen)) {
      element.animate(
        [
          { opacity: 0, filter: "blur(6px)" },
          { opacity: 1, filter: "blur(0px)" },
        ],
        {
          duration: 220,
          delay: 90,
          easing: "ease-out",
          fill: "backwards",
        },
      );
    }
    screen
      .querySelector<HTMLElement>('[data-bots-motion="header-avatar"] svg')
      ?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1 }], {
        duration: 360,
        easing: "linear",
        fill: "backwards",
      });
    screen.querySelector<HTMLElement>('[data-bots-motion="header-title"]')?.animate(
      [
        { opacity: 0, transform: "scale(0.6)" },
        { opacity: 1, transform: "scale(1)" },
      ],
      {
        duration: 260,
        delay: 230,
        easing: "cubic-bezier(0.34, 1.4, 0.64, 1)",
        fill: "backwards",
      },
    );

    card.style.transformOrigin = geometry.origin;
    const collapse = card.animate(
      [
        {
          transform: "scale(1)",
          opacity: 1,
          clipPath: geometry.clip.full,
          backgroundColor: restBg,
        },
        {
          clipPath: geometry.clip.mid,
          backgroundColor: discBg,
          opacity: 1,
          offset: 0.34,
        },
        {
          clipPath: geometry.clip.circle,
          backgroundColor: discBg,
          opacity: 1,
          offset: 0.74,
        },
        {
          transform: `scale(${geometry.scale})`,
          opacity: 0,
          clipPath: geometry.clip.circle,
          backgroundColor: discBg,
        },
      ],
      { duration: 360, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "forwards" },
    );
    try {
      await collapse.finished;
    } catch {}
  })();

  closingPromises.set(card, run);
  return run;
}
