// A pair of light trails runs behind the cards. The centre stays clear for gameplay.
const tracks = Array.from({ length: 33 }, (_, i) => {
  const d = i - 16
  return `M-50 ${210 + d * 14} C260 ${560 - d * 5} 400 ${640 + d * 8} 774 ${423 + d * 3} S1280 ${270 + d * 14} 1650 ${555 - d * 10}`
})

export default function StandBackdrop() {
  return <svg className="stand-traces" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="stand-trace">
        <stop stopColor="#ff650b" />
        <stop offset=".18" stopColor="#ffac46" />
        <stop offset=".43" stopColor="#ff7016" stopOpacity=".09" />
        <stop offset=".58" stopColor="#ff7016" stopOpacity=".09" />
        <stop offset=".83" stopColor="#ff8d24" />
        <stop offset="1" stopColor="#ff5c0b" />
      </linearGradient>
    </defs>
    {tracks.map((path, i) => <path key={i} d={path} stroke="url(#stand-trace)"
      strokeWidth={i === 16 ? 2 : 1} opacity={i === 16 ? .95 : .35 - Math.abs(i-16)*.019} />)}
    {[5, 10, 16, 24, 27].map(i => <path key={i} d={tracks[i]} stroke="#ffca82" strokeWidth="3"
      strokeLinecap="round" strokeDasharray={`2 ${175 + i * 7}`} strokeDashoffset={i * 13}
      opacity=".94" />)}
  </svg>
}
