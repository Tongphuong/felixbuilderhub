// External season switch (no inline script: live CSP). Imported by the kid screens ONLY (home, homework,
// library, companion, leaderboard); the parent page and the main site never load it.
import { applySeason } from '../lib/r2l-season.mjs';

applySeason(window);
