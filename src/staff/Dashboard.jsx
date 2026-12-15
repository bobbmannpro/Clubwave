import { useState } from 'react'
import { useApi, Icon, Empty, fmtDay } from '../ui/kit.jsx'

// Owner dashboard. Colors: fixed categorical order (validated: CVD ΔE ≥ 9 adjacent); light hues are backed by a labeled totals list.
const DEPTS = [
  ['dues', 'Membership dues', '#2a78d6'], ['swim', 'Swim lessons', '#eb6834'], ['spa', 'Spa', '#1baf7a'],
  ['programs', 'Programs', '#eda100'], ['cafe', 'Café', '#e87ba4'], ['retail', 'Retail', '#008300'],
]
const usd = (n) => '$' + Math.round(n).toLocaleString()

export function Dashboard({ go }) {
  const [days, setDays] = useState(30)
  const [d] = useApi(`/dashboard?days=${days}`, [days])
  return (
    <>
      <div className="s-head"><h2 className="grow">Dashboard</h2>
        <div className="seg">{[7, 30, 90].map((n) => <button key={n} className={days === n ? 'on' : ''} onClick={() => setDays(n)}>{n} days</button>)}</div>
      </div>
      <div className="s-page"><div className="s-page-in col gap16">
        {!d ? <Empty>Loading…</Empty> : (
          <>
            <div className="kpis">
              <Kpi label={`Revenue · last ${days} days`} value={usd(d.revenue)} />
              <Kpi label="Monthly dues (active members)" value={usd(d.members.mrr)} sub={`${d.members.active} active · ${d.members.frozen} frozen`} />
              <Kpi label="Check-ins today" value={d.checkins.today} sub={`${d.checkins.week} this week`} onClick={() => go('frontdesk')} />
              <Kpi label="Group X fill · 2 weeks" value={`${d.classFill}%`} onClick={() => go('groupx')} />
              <Kpi label="Spa utilization · 2 weeks" value={`${d.spaUtil}%`} onClick={() => go('spa')} />
              <Kpi label="Balance due" value={usd(d.balanceDue)} tone={d.balanceDue > 0 ? 'bad' : ''} onClick={() => go('clients')} />
            </div>
            <div className="card pad col gap16">
              <div className="row between wrap"><div><div className="b">Revenue by day</div><div className="xs muted">{fmtDay(d.from)} – {fmtDay(d.to)} · lessons and spa count on the day they happen</div></div></div>
              <RevenueChart series={d.series} />
              <div className="dash-legend">
                {DEPTS.map(([k, label, c]) => (
                  <div key={k} className="row between"><span className="row" style={{ gap: 8 }}><i className="sw" style={{ background: c }} />{label}</span><span className="b">{usd(d.totals[k])}</span></div>
                ))}
              </div>
            </div>
            <div className="row wrap gap16" style={{ alignItems: 'stretch' }}>
              <div className="card pad col grow" style={{ minWidth: 260 }}>
                <div className="b">Next 7 days</div>
                <div className="dash-rows">
                  <Row icon="swim" label="Swim lessons" value={d.upcoming.lessons} onClick={() => go('calendar')} />
                  <Row icon="gx" label="Group X spots booked" value={d.upcoming.classes} onClick={() => go('groupx')} />
                  <Row icon="sun" label="Spa appointments" value={d.upcoming.spa} onClick={() => go('spa')} />
                  <Row icon="tool" label="Open maintenance requests" value={d.maintenanceOpen} onClick={() => go('maintenance')} />
                </div>
              </div>
              <div className="card pad col grow" style={{ minWidth: 260 }}>
                <div className="b">Members at risk</div>
                <div className="xs muted">Active members with no check-in in 10+ days. A quick call keeps them coming.</div>
                {d.atRisk.length === 0 ? <div className="sm muted">Everyone's been in recently.</div> : (
                  <div className="dash-rows">{d.atRisk.map((m) => <div key={m.id} className="row between"><span><span className="b sm">{m.parent}</span> <span className="xs muted">· {m.plan}</span></span><span className="xs muted">{m.last ? `last in ${fmtDay(m.last)}` : 'no visits'}</span></div>)}</div>
                )}
              </div>
              <div className="card pad col grow" style={{ minWidth: 220 }}>
                <div className="b">Members</div>
                <div className="dash-rows">
                  <Row label="Active" value={d.members.active} /><Row label="Frozen" value={d.members.frozen} /><Row label="Lessons only (non-members)" value={d.members.nonmembers} /><Row label="New this month" value={d.members.newThisMonth} />
                </div>
              </div>
            </div>
          </>
        )}
      </div></div>
    </>
  )
}

const Kpi = ({ label, value, sub, tone, onClick }) => (
  <button className={`kpi ${tone || ''}`} onClick={onClick} disabled={!onClick}>
    <span className="xs muted">{label}</span><span className="kpi-v">{value}</span>{sub && <span className="xs muted">{sub}</span>}
  </button>
)
const Row = ({ icon, label, value, onClick }) => (
  <button className="row between dash-row" onClick={onClick} disabled={!onClick}><span className="row" style={{ gap: 8 }}>{icon && <Icon n={icon} size={16} />}{label}</span><span className="b">{value}</span></button>
)

// Stacked daily bars. 2px surface gap between segments, 4px rounded top on each day's stack, hover tooltip per day.
function RevenueChart({ series }) {
  const [hover, setHover] = useState(null)
  const W = 720, H = 220, padL = 44, padB = 22, max = Math.max(1, ...series.map((x) => x.total))
  const step = niceStep(max), top = Math.ceil(max / step) * step
  const bw = (W - padL) / series.length, y = (v) => (H - padB) - (v / top) * (H - padB - 8)
  return (
    <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="rev-chart" role="img" aria-label="Daily revenue by department, stacked bars">
        {Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}><line x1={padL} x2={W} y1={y(v)} y2={y(v)} stroke="#e6e6e6" strokeWidth="1" /><text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#8a8a8a">{v >= 1000 ? `$${v / 1000}k` : `$${v}`}</text></g>
        ))}
        {series.map((x, i) => {
          let acc = 0
          const segs = DEPTS.filter(([k]) => x[k] > 0).map(([k, , c]) => { const y0 = y(acc), y1 = y(acc + x[k]); acc += x[k]; return { k, c, y0, y1 } })
          const bx = padL + i * bw + bw * 0.15, w = Math.max(2, bw * 0.7)
          return (
            <g key={x.date} onMouseEnter={() => setHover(i)}>
              <rect x={padL + i * bw} y={0} width={bw} height={H - padB} fill="transparent" />
              {segs.map((s, j) => {
                const h = Math.max(0, s.y0 - s.y1 - (j < segs.length - 1 ? 2 : 0)), last = j === segs.length - 1
                return last && h > 4
                  ? <path key={s.k} d={`M${bx},${s.y0}V${s.y1 + 4}Q${bx},${s.y1} ${bx + 4},${s.y1}H${bx + w - 4}Q${bx + w},${s.y1} ${bx + w},${s.y1 + 4}V${s.y0}Z`} fill={s.c} opacity={hover == null || hover === i ? 1 : 0.45} />
                  : <rect key={s.k} x={bx} y={s.y0 - h} width={w} height={h} fill={s.c} opacity={hover == null || hover === i ? 1 : 0.45} />
              })}
              {(i % Math.ceil(series.length / 8) === 0) && <text x={bx + w / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#8a8a8a">{x.date.slice(5).replace('-', '/')}</text>}
            </g>
          )
        })}
      </svg>
      {hover != null && (
        <div className="chart-tip" style={{ left: `${Math.min(80, ((padL + hover * bw) / W) * 100)}%` }}>
          <div className="b sm">{fmtDay(series[hover].date)} · ${Math.round(series[hover].total).toLocaleString()}</div>
          {DEPTS.filter(([k]) => series[hover][k] > 0).map(([k, l, c]) => <div key={k} className="xs row between" style={{ gap: 12 }}><span className="row" style={{ gap: 6 }}><i className="sw" style={{ background: c }} />{l}</span><span>${Math.round(series[hover][k])}</span></div>)}
        </div>
      )}
    </div>
  )
}
const niceStep = (max) => { const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) }
