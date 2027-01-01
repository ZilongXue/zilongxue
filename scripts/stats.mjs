// Draws the GitHub stats images in assets/ from public GitHub data.
// Runs in .github/workflows/stats.yml. Needs GITHUB_TOKEN.
import { writeFileSync } from 'node:fs';

const LOGIN = 'ZilongXue';
const query = `query($login: String!) {
  user(login: $login) {
    pullRequests { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      nodes {
        stargazerCount
        languages(first: 20, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name } } }
      }
    }
    contributionsCollection {
      totalCommitContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { login: LOGIN } }),
});
const body = await res.json();
if (!res.ok || body.errors || !body.data?.user) throw new Error(JSON.stringify(body.errors ?? body));
const user = body.data.user;

const repos = user.repositories.nodes;
const calendar = user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks.map((w) => ({
  date: w.contributionDays[0].date,
  count: w.contributionDays.reduce((n, d) => n + d.contributionCount, 0),
}));
const stats = [
  ['Stars earned', repos.reduce((n, r) => n + r.stargazerCount, 0)],
  ['Contributions, past year', calendar.totalContributions],
  ['Commits, past year', user.contributionsCollection.totalCommitContributions],
  ['Pull requests', user.pullRequests.totalCount],
];
const sizes = {};
for (const r of repos) for (const e of r.languages.edges) sizes[e.node.name] = (sizes[e.node.name] ?? 0) + e.size;
const totalSize = Object.values(sizes).reduce((a, b) => a + b, 0);
const langs = Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, s]) => [name, (100 * s) / totalSize]);

const themes = {
  light: { bg: '#ffffff', border: '#d1d9e0', ink: '#191919', muted: '#666666', track: '#efefef', accent: '#257de0',
    hues: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'] },
  dark: { bg: '#0d1117', border: '#3d444d', ink: '#efefef', muted: '#9c9c9c', track: '#262c36', accent: '#338ced',
    hues: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] },
};
// A language keeps its color when the ranking changes.
const hueOf = { Python: 0, Java: 1, TypeScript: 2, JavaScript: 3, CSS: 4, Dockerfile: 5, HTML: 6, Shell: 7 };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => n.toLocaleString('en-US');

const card = (t, w, h, title, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="8" fill="${t.bg}" stroke="${t.border}"/>
<text x="24" y="36" font-size="16" font-weight="600" fill="${t.ink}">${esc(title)}</text>
${inner}
</svg>
`;

const statsCard = (t) => card(t, 410, 200, 'GitHub stats', stats.map(([label, n], i) => {
  const x = 24 + (i % 2) * 186, y = 84 + Math.floor(i / 2) * 68;
  return `<text x="${x}" y="${y}" font-size="28" font-weight="600" fill="${t.accent}">${num(n)}</text>
<text x="${x}" y="${y + 20}" font-size="13" fill="${t.muted}">${esc(label)}</text>`;
}).join('\n'));

const langCard = (t) => card(t, 410, 200, 'Most used languages', langs.map(([name, pct], i) => {
  const y = 66 + i * 27, w = Math.max(4, (190 * pct) / langs[0][1]);
  const color = name in hueOf ? t.hues[hueOf[name]] : t.muted;
  return `<text x="24" y="${y + 4}" font-size="13" fill="${t.ink}">${esc(name)}</text>
<rect x="130" y="${y - 5}" width="190" height="10" rx="4" fill="${t.track}"/>
<rect x="130" y="${y - 5}" width="${w.toFixed(1)}" height="10" rx="4" fill="${color}"/>
<text x="386" y="${y + 4}" font-size="13" text-anchor="end" fill="${t.muted}">${pct.toFixed(1)}%</text>`;
}).join('\n'));

const activityCard = (t) => {
  const W = 832, left = 24, base = 160, plot = 96, step = (W - 48) / weeks.length;
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const peak = weeks.findIndex((w) => w.count === max);
  let lastX = -99;
  const marks = weeks.map((w, i) => {
    const x = left + i * step, h = w.count ? Math.max(3, (plot * w.count) / max) : 0, r = Math.min(4, h);
    const bw = step - 3;
    let out = h ? `<path d="M${x.toFixed(1)} ${base}v${-(h - r).toFixed(1)}q0 ${-r} ${r} ${-r}h${(bw - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}v${(h - r).toFixed(1)}z" fill="${t.accent}"/>` : '';
    if (i === peak && w.count) out += `<text x="${Math.min(W - 40, Math.max(40, x + bw / 2)).toFixed(1)}" y="${(base - h - 7).toFixed(1)}" font-size="12" text-anchor="middle" fill="${t.ink}">${num(w.count)}</text>`;
    const month = w.date.slice(0, 7);
    if (i && month !== weeks[i - 1].date.slice(0, 7) && x - lastX > 40 && x < W - 45) {
      lastX = x;
      out += `<text x="${x.toFixed(1)}" y="${base + 20}" font-size="12" fill="${t.muted}">${new Date(w.date).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
    }
    return out;
  }).join('\n');
  return card(t, W, 196, 'Contributions per week, past year', `<path d="M${left} ${base + 0.5}H${W - 24}" stroke="${t.border}"/>\n${marks}`);
};

for (const [name, t] of Object.entries(themes)) {
  writeFileSync(`assets/stats-${name}.svg`, statsCard(t));
  writeFileSync(`assets/languages-${name}.svg`, langCard(t));
  writeFileSync(`assets/activity-${name}.svg`, activityCard(t));
}
console.log(JSON.stringify({ stats, langs, max: Math.max(...weeks.map((w) => w.count)) }));
