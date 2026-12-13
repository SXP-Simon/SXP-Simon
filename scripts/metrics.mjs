// Both layouts use the same six metrics and keep the page transparent.
export function renderMetrics({ stars, repos, pulls, issues, reviews, days }, compact = false) {
  const number = value => {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid metric')
    return value.toLocaleString('en-US')
  }
  if (days > 365) throw new Error('Expected at most 365 active days')
  const angle = days * 360 / 365
  const arc = 2 * Math.PI * 57 * days / 365
  const ticks = Array.from({ length: 60 }, (_, i) =>
    `<path transform="rotate(${i * 6})" d="M0 -68v${i % 5 ? 3 : 7}"/>`).join('\n        ')

  const items = [
    ['Recent repos', repos, 'M4 17V4a2 2 0 0 1 2-2h13v13H6a2.5 2.5 0 0 0 0 5h2m8 0h3v-5M8 6h7M11 18v4l1.5-1 1.5 1v-4'],
    ['PRs opened', pulls, 'M6 8v8m6-11h3a3 3 0 0 1 3 3v8M15 2l-3 3 3 3M6 3a2.5 2.5 0 1 0 .01 0M6 16a2.5 2.5 0 1 0 .01 0M18 16a2.5 2.5 0 1 0 .01 0'],
    ['PRs reviewed', reviews, 'M4 3h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM8 10l3 3 5-6'],
    ['Issues opened', issues, 'M12 2.5a9.5 9.5 0 1 0 .01 0M12 10.5a1.5 1.5 0 1 0 .01 0'],
  ]
  const half = compact ? 157 : 110
  const rows = items.map(([label, value, path], i) => `
      <g transform="translate(0 ${i * 39})">
        <path class="icon" transform="translate(${-half} -10) scale(.83)" d="${path}"/>
        <text class="label" x="${-half + 31}" y="6">${label}</text>
        <path class="leader" d="M${-half + 145} 2H${half - 48}"/>
        <text class="count" x="${half}" y="7">${number(value)}</text>
      </g>`).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${compact ? '400 366' : '660 200'}" role="img" aria-labelledby="title desc">
  <title id="title">Helian Nuits · GitHub</title>
  <desc id="desc">${number(stars)} stars on original public repositories, ${repos} recent public repositories contributed to, ${pulls} PRs opened, ${reviews} PRs reviewed for others, ${issues} issues opened and ${days} active days in the last 365 days.</desc>
  <style>
    text { fill: #243553; font-family: "Times New Roman", "Liberation Serif", serif; text-anchor: middle }
    .figure { font-size: 45px; letter-spacing: -1px }
    .caption { font-size: 20px; font-style: italic; fill: #425f87 }
    .count { text-anchor: end; font-size: 23px }
    .label, .unit { font: 16px "Segoe UI", sans-serif; text-anchor: start; fill: #50647f }
    .unit { font-size: 13px; text-anchor: middle; letter-spacing: 2px }
    .line { stroke: #6184af; fill: none }
    .accent { fill: #ab702a }
    .blue { fill: #4f7cb7 }
    .progress { stroke: #517db5; stroke-width: 3; stroke-linecap: round; fill: none }
    .icon { stroke: #466b9a; fill: none; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round }
    .leader { fill: none; stroke: #6585ad; stroke-width: 1.4; stroke-dasharray: 0 5; stroke-linecap: round; opacity: .6 }
    @media (prefers-color-scheme: dark) {
      text { fill: #f0eee9 }
      .caption, .count { fill: #bfd7fa }
      .label, .unit { fill: #acbfd7 }
      .line, .leader { stroke: #87a8d3 }
      .progress, .icon { stroke: #9abfec }
      .accent { fill: #ebc995 }
      .blue { fill: #c3dcff }
    }
    @media (prefers-reduced-motion: no-preference) {
      .glint { animation: breathe 5s ease-in-out infinite }
      .late { animation-delay: -2.5s }
      .satellite { animation: drift 32s linear infinite }
      .halo { animation: pulse 4s ease-out infinite }
    }
    @keyframes breathe { 0%, 100% { opacity: 1; transform: scale(1) } 50% { opacity: .55; transform: scale(.7) } }
    @keyframes drift { to { transform: rotate(360deg) } }
    @keyframes pulse { from { transform: scale(.55); opacity: .45 } to { transform: scale(1.35); opacity: 0 } }
  </style>
  <defs>
    <path id="star" d="M0-10C1-2 2-1 8 0C2 1 1 2 0 10C-1 2-2 1-8 0C-2-1-1-2 0-10"/>
  </defs>
  <g transform="translate(${compact ? '101 83' : '102 86'})">
    <g transform="rotate(-23)">
      <ellipse rx="92" ry="40" class="line" opacity=".55"/>
      <ellipse rx="100" ry="49" class="line" opacity=".42" stroke-dasharray="1 6"/>
      <g transform="scale(1 .49)">
        <g class="satellite"><circle cx="-100" r="2.5" class="blue" transform="scale(1 2)"/></g>
      </g>
    </g>
    <g transform="translate(66 -53)"><use xlink:href="#star" class="accent glint"/></g>
    <g transform="translate(-67 53) scale(.78)"><use xlink:href="#star" class="blue glint late"/></g>
    <g transform="translate(-43 -45) scale(.52)"><use xlink:href="#star" class="blue"/></g>
    <circle cx="52" cy="42" r="1.8" class="accent"/>
    <circle cx="-52" cy="-33" r="1.4" class="blue"/>
    <text y="13" class="figure">${number(stars)}</text>
    <text y="94" class="caption">Stars received</text>
  </g>
  <g transform="translate(${compact ? '301 83' : '558 86'})">
    <g class="line" opacity=".55" stroke-width="1.2">
        ${ticks}
    </g>
    <circle r="57" class="line" stroke-width="2" opacity=".17"/>
    <circle r="57" class="progress" transform="rotate(-90)" stroke-dasharray="${arc.toFixed(3)} 360" opacity="${days ? 1 : 0}"/>
    <g transform="rotate(${angle.toFixed(3)})">
      <g transform="translate(0 -57)" class="accent">
        <circle r="7" class="halo" opacity=".22"/>
        <circle r="3.8"/>
      </g>
    </g>
    <text class="figure" y="6">${number(days)}</text>
    <text class="unit" y="29">of 365</text>
    <text y="94" class="caption">Active days</text>
  </g>
  <g transform="translate(${compact ? '200 219' : '330 42'})">${rows}
  </g>
</svg>\n`
}
