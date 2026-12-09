/**
 * Lighthouse CI: audits the production build on every push.
 * The dashboard is desktop-first, so the desktop preset is used; scores for
 * a throttled phone are listed in the README.
 */
module.exports = {
  ci: {
    collect: {
      startServerCommand: "npm run start -- -p 3100",
      startServerReadyPattern: "Ready",
      url: ["http://localhost:3100/", "http://localhost:3100/airport/LTFM"],
      numberOfRuns: 3,
      settings: { preset: "desktop" },
    },
    assert: {
      assertions: {
        "categories:accessibility": ["error", { minScore: 0.95 }],
        "categories:seo": ["error", { minScore: 0.95 }],
        // Live weather/traffic APIs can fail on CI runners and log console errors.
        "categories:best-practices": ["warn", { minScore: 0.9 }],
        // The WebGL map dominates main-thread time on CI machines.
        "categories:performance": ["warn", { minScore: 0.8 }],
      },
    },
    upload: { target: "temporary-public-storage" },
  },
};
