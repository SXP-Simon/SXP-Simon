// On Actions, use the repository's GITHUB_TOKEN, never a personal access token.
// Local accounts with private access may see additional contribution days.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { renderMetrics } from './metrics.mjs'

const query = `query ($from: DateTime!, $to: DateTime!) {
  panache: repository(owner: "SXP-Simon", name: "Panache") { latestRelease { tagName } }
  digest: repository(owner: "SXP-Simon", name: "astrbot_plugin_qq_group_daily_analysis") {
    latestRelease { tagName }
  }
  user(login: "SXP-Simon") {
    id
    contributionsCollection(from: $from, to: $to) {
      contributionYears
      contributionCalendar { weeks { contributionDays { date contributionCount } } }
    }
  }
  issues: search(type: ISSUE, query: "is:public is:issue author:SXP-Simon") { issueCount }
  pulls: search(type: ISSUE, query: "is:public is:pr author:SXP-Simon") { issueCount }
  reviews: search(type: ISSUE, query: "is:public is:pr reviewed-by:SXP-Simon -author:SXP-Simon") { issueCount }
}`

const owned = `query ($cursor: String) {
  user(login: "SXP-Simon") {
    items: repositories(first: 100, after: $cursor, ownerAffiliations: [OWNER], privacy: PUBLIC, isFork: false) {
      nodes { stargazerCount }
      pageInfo { hasNextPage endCursor }
    }
  }
}`

const contributed = `query ($cursor: String) {
  user(login: "SXP-Simon") {
    items: repositoriesContributedTo(
      first: 100, after: $cursor, includeUserRepositories: true
      contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, PULL_REQUEST_REVIEW]
    ) {
      nodes { visibility }
      pageInfo { hasNextPage endCursor }
    }
  }
}`

const repoFields = `nameWithOwner visibility isFork stargazerCount owner { avatarUrl(size: 48) }`

const authored = connection => `query ($cursor: String) {
  user(login: "SXP-Simon") {
    items: ${connection} {
      nodes { repository { ${repoFields} } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`
const merged = authored('pullRequests(first: 100, after: $cursor, states: [MERGED])')
const opened = authored('issues(first: 100, after: $cursor)')

// Include older commit-only projects outside GitHub's recent repositories list.
const commitsByYear = `query ($from: DateTime!, $to: DateTime!) {
  user(login: "SXP-Simon") {
    contributionsCollection(from: $from, to: $to) {
      commitContributionsByRepository(maxRepositories: 100) {
        repository { ${repoFields} }
      }
    }
  }
}`

const maxProjects = 20
const statsBatchSize = 10

// Diminishing returns per contribution type limit the effect of splitting
// commits or opening many issues. Stars boost the result on a log scale.
export function projectScore({ pulls, commits, issues, stars }) {
  const contribution = 3 * Math.log2(1 + pulls)
    + 1.5 * Math.log2(1 + commits)
    + Math.log2(1 + issues)
  const reach = 1 + Math.log10(1 + stars)
  return Math.sqrt(contribution) * reach
}

// Prefer project favicons and logos over platform-specific app icons.
const iconNames = [
  /^logo[-_](ios|android|linux)\.png$/,
  /^favicon\.(svg|png|webp)$/,
  /^(?:.*[-_])?favicon[-_](64|48|96|128|32)(?:x\1)?\.png$/,
  /^logo\.(svg|png|webp|jpe?g)$/,
  /^icon[-_]colou?r\.(png|svg)$/,
  /^(app[-_]?)?icon\.(svg|png|webp)$/,
  /^(apple-touch-icon|ic_launcher|favicon)\.(png|ico)$/,
]

export function selectIcon(paths) {
  let best, rank = Infinity
  for (const path of paths) {
    if (/(^|\/)(node_modules|vendor|examples?|demos?|tests?|fixtures|providers|\.repos|\.idea|\.\.?)\//i.test(path)) continue
    const file = path.split('/').pop().toLowerCase()
    const priority = iconNames.findIndex(pattern => pattern.test(file))
    if (priority < 0) continue
    if (priority < rank || (priority === rank && path.length < best.length)) {
      best = path
      rank = priority
    }
  }
  return best
}

function projectIcon(name) {
  try {
    const filter = '[.tree[] | select(.type == "blob" and .mode != "120000" and .size > 64 and .size <= 524288) | .path | select(test("(?i)(icon|logo|ic_launcher)[^/]*[.](svg|png|webp|jpe?g|ico)$"))]'
    const paths = execFileSync('gh', ['api', `repos/${name}/git/trees/HEAD?recursive=1`, '--jq', filter],
      { encoding: 'utf8', timeout: 12000, maxBuffer: 4 * 1024 * 1024 })
    const path = selectIcon(JSON.parse(paths))
    if (path) return `https://raw.githubusercontent.com/${name}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`
  } catch {
    console.warn(`Could not inspect ${name}, using the owner's GitHub avatar`)
  }
}

function github(document, variables) {
  const args = ['api', 'graphql', '-f', 'query=' + document]
  for (const [key, value] of Object.entries(variables)) {
    if (value) args.push('-f', key + '=' + value)
  }
  const response = JSON.parse(execFileSync('gh', args, { encoding: 'utf8', timeout: 30000 }))
  if (response.errors?.length || !response.data) throw new Error('Incomplete GitHub response')
  return response.data
}

function count(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid GitHub count')
  return n
}

function* paginate(request, document) {
  let cursor
  for (;;) {
    const { nodes, pageInfo } = request(document, { cursor }).user.items
    yield* nodes
    if (pageInfo.hasNextPage === false) return
    if (!pageInfo.endCursor || pageInfo.endCursor === cursor) throw new Error('Invalid pagination cursor')
    cursor = pageInfo.endCursor
  }
}

export function getMetrics(now = new Date(), request = github) {
  // Use 365 completed calendar dates, ending yesterday in Shanghai.
  const day = 86400000
  const today = Math.floor((now.getTime() + 8 * 3600000) / day)
  const date = i => new Date((today - 365 + i) * day).toISOString().slice(0, 10)
  const data = request(query, { from: date(0) + 'T00:00:00Z', to: date(364) + 'T23:59:59Z' })
  const weeks = data.user.contributionsCollection.contributionCalendar.weeks
  const days = weeks.flatMap(week => week.contributionDays)
  if (days.length !== 365 || days.some((d, i) => d.date !== date(i))) {
    throw new Error('Expected 365 consecutive days')
  }

  let stars = 0, repos = 0
  for (const repo of paginate(request, owned)) {
    stars += count(repo.stargazerCount)
  }
  for (const repo of paginate(request, contributed)) {
    if (!repo.visibility) throw new Error('Missing repository visibility')
    if (repo.visibility === 'PUBLIC') repos++
  }
  return {
    authorId: data.user.id,
    years: data.user.contributionsCollection.contributionYears,
    panache: data.panache.latestRelease?.tagName,
    digest: data.digest.latestRelease?.tagName,
    stars: count(stars), repos,
    days: days.filter(d => count(d.contributionCount) > 0).length,
    issues: count(data.issues.issueCount), pulls: count(data.pulls.issueCount), reviews: count(data.reviews.issueCount),
  }
}

export function getHighlights({ authorId, years }, request = github) {
  const projects = new Map()
  function include({ repository }, isMerged = false) {
    const { nameWithOwner: name, visibility, isFork, stargazerCount } = repository
    if (visibility !== 'PUBLIC' || isFork !== false || /^(SXP-Simon|NCUSCC|NCUHOME)\//i.test(name)) return
    if (!/^[a-z\d-]+\/[a-z\d._-]+$/i.test(name)) throw new Error('Invalid repository name')
    const stars = count(stargazerCount)
    const project = projects.get(name) ?? { name, stars, pulls: 0, avatar: repository.owner.avatarUrl }
    if (isMerged) project.pulls++
    projects.set(name, project)
  }
  for (const item of paginate(request, merged)) include(item, true)
  for (const item of paginate(request, opened)) include(item)
  for (const year of years) {
    const { user } = request(commitsByYear, {
      from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z`,
    })
    for (const item of user.contributionsCollection.commitContributionsByRepository) include(item)
  }

  // Score every candidate before applying the display limit. A smaller
  // repository with substantial work can outrank a much larger one.
  const candidates = [...projects.values()]
  const results = []
  for (let i = 0; i < candidates.length; i += statsBatchSize) {
    const batch = getProjectStats(candidates.slice(i, i + statsBatchSize), authorId, request)
    results.push(...batch.filter(p => p.pulls || p.issues || p.commits))
  }
  return results
    .sort((a, b) => projectScore(b) - projectScore(a) || b.pulls - a.pulls
      || b.commits - a.commits || b.issues - a.issues || b.stars - a.stars
      || a.name.localeCompare(b.name))
    .slice(0, maxProjects)
}

// Count issues and default-branch commits once per displayed repository, not per PR.
export function getProjectStats(projects, authorId, request = github) {
  if (!projects.length) return []
  const fields = projects.map(({ name }, i) => {
    const [owner, repo] = name.split('/')
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ...Stats }`
  })
  const data = request(`query ($author: ID!) {
    ${fields.join('\n')}
  }
  fragment Stats on Repository {
    issues(first: 1, filterBy: { createdBy: "SXP-Simon" }) { totalCount }
    defaultBranchRef {
      target { ... on Commit { history(first: 1, author: { id: $author }) { totalCount } } }
    }
  }`, { author: authorId })
  return projects.map((project, i) => {
    const repo = data[`r${i}`]
    return {
      ...project,
      issues: count(repo.issues.totalCount),
      commits: repo.defaultBranchRef === null ? 0 : count(repo.defaultBranchRef.target.history.totalCount),
    }
  })
}

function countCell(url, value) {
  const label = count(value) === 0 ? '0' : `<a href="${url}">${value}</a>`
  return `      <td align="right">${label}</td>`
}

export function updateRepositories(readme, projects) {
  const start = '    <!-- contributions:start -->'
  const end = '    <!-- contributions:end -->'
  const first = readme.indexOf(start)
  const last = readme.indexOf(end)
  if (first < 0 || last < first || first !== readme.lastIndexOf(start) || last !== readme.lastIndexOf(end)) {
    throw new Error('Expected one contributions section in README.md')
  }
  const newline = readme.includes('\r\n') ? '\r\n' : '\n'
  const rows = projects.map(({ name, stars, pulls, issues, commits, icon, avatar }) => {
    const [owner, repo] = name.split('/')
    const url = 'https://github.com/' + name
    const src = (icon || avatar).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
    const starLabel = stars < 1000 ? String(stars) : (stars / 1000).toFixed(1) + 'k'
    return [
      '    <tr>',
      `      <td><a href="${url}"><img src="${src}" width="20" height="20" align="absmiddle" alt=""> &nbsp;${owner}/<wbr><strong>${repo}</strong></a></td>`,
      `      <td align="right">${starLabel}</td>`,
      countCell(`${url}/pulls?q=is%3Apr+is%3Amerged+author%3ASXP-Simon`, pulls),
      countCell(`${url}/issues?q=is%3Aissue+author%3ASXP-Simon`, issues),
      countCell(`${url}/commits/?author=SXP-Simon`, commits),
      '    </tr>',
    ].join(newline)
  })
  if (!rows.length) throw new Error('No qualifying repositories returned, preserving previous profile')
  return readme.slice(0, first + start.length) + newline + rows.join(newline) + newline + readme.slice(last)
}

export function updateRelease(svg, tag) {
  // Leave the last good label in place if the repo has no current release.
  if (!tag) return svg
  const version = /^v?(\d+\.\d+\.\d+)$/.exec(tag)
  if (!version || version[1].length > 12) throw new Error('Unexpected release format')
  const field = /(<text id="release"[^>]*>)[^<]*(<\/text>)/
  if (!field.test(svg)) throw new Error('Missing SVG release field')
  return svg.replace(field, (_, start, end) => start + 'v' + version[1] + end)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const metrics = getMetrics()
  const projects = getHighlights(metrics)
    .map(project => ({ ...project, icon: projectIcon(project.name) }))
  const files = {
    'README.md': text => updateRepositories(text, projects),
    'image/panache.svg': svg => updateRelease(svg, metrics.panache),
    'image/digest.svg': svg => updateRelease(svg, metrics.digest),
    'image/metrics.svg': () => renderMetrics(metrics),
    'image/metrics-compact.svg': () => renderMetrics(metrics, true),
  }
  // Validate all generated sections before changing any files.
  const updates = Object.entries(files).map(([name, update]) => {
    const file = new URL(`../${name}`, import.meta.url)
    const original = existsSync(file) ? readFileSync(file, 'utf8') : ''
    return { file, original, content: update(original) }
  })
  for (const { file, original, content } of updates) {
    if (content !== original) writeFileSync(file, content)
  }
}
