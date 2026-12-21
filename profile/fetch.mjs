import { readFile, writeFile, mkdir } from 'node:fs/promises';

const cfg = JSON.parse(await readFile(new URL('./config.json', import.meta.url)));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN ausente: usando dados de exemplo.');
  process.exit(0);
}

const query = `query($login:String!){
  user(login:$login){
    followers{totalCount}
    pullRequests{totalCount}
    issues{totalCount}
    repositories(ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,first:100){
      totalCount
      nodes{ stargazerCount languages(first:10,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } }
    }
    contributionsCollection{
      totalCommitContributions
      contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
  body: JSON.stringify({ query, variables: { login: cfg.username } })
});
const json = await res.json();feat: adiciona fetch.mjs que busca os dados reais do GitHub
if (!res.ok || json.errors || !json.data?.user) {
  console.log('Falha ao buscar dados, usando exemplo:', JSON.stringify(json.errors || res.status));
  process.exit(0);
}
const u = json.data.user;
const langs = {};
let stars = 0;
for (const r of u.repositories.nodes) {
  stars += r.stargazerCount;
  for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
}
const cal = u.contributionsCollection.contributionCalendar;
const data = {
  fetchedAt: new Date().toISOString(),
  followers: u.followers.totalCount,
  commits: u.contributionsCollection.totalCommitContributions,
  prs: u.pullRequests.totalCount,
  issues: u.issues.totalCount,
  stars,
  repos: u.repositories.totalCount,
  languages: langs,
  total: cal.totalContributions,
  days: cal.weeks.flatMap((w) => w.contributionDays)
};
await mkdir(new URL('./data/', import.meta.url), { recursive: true });
await writeFile(new URL('./data/github.json', import.meta.url), JSON.stringify(data));
console.log('Dados salvos:', data.commits, 'commits,', data.repos, 'repos,', data.days.length, 'dias.');
