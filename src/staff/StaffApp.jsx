import { useState } from 'react'
import { useApp, Icon, Avatar, useNavStack, cap, BizMark } from '../ui/kit.jsx'
import Calendar from './Calendar.jsx'
import { ProgramsPage, Messages } from './Pages.jsx'
import { Clients } from './People.jsx'
import { AvailabilityPage } from './Schedule.jsx'
import { SettingsPage } from './Settings.jsx'
import { BookForClient } from './ClientMode.jsx'
import { LanesPage } from './Lanes.jsx'
import { MaintenancePage } from './Maintenance.jsx'
import { GroupXPage } from './GroupX.jsx'
import { Dashboard } from './Dashboard.jsx'
import { FrontDesk } from './FrontDesk.jsx'
import { SpaStaff } from './SpaStaff.jsx'

// Sidebar groups (computer). Phone shows four as tabs and the rest under "More". Sections follow the business's features.
const sections = (feat, isMgr, t) => [
  ['', [feat('dashboard') && isMgr && ['dashboard', 'Dashboard', 'home'], feat('frontdesk') && ['frontdesk', 'Front desk', 'user']]],
  ['Schedule', [['calendar', 'Calendar', 'cal'], ['book', 'Book for a client', 'plus'], feat('lanes') && ['lanes', 'Lanes', 'lane'], ['availability', 'Hours', 'clock'], feat('classes') && ['groupx', 'Classes', 'gx'], feat('spa') && ['spa', 'Spa', 'sun']]],
  ['People', [['clients', 'Clients', 'users'], ['clientview', 'Client view', 'user'], feat('programs') && ['programs', 'Programs', 'trophy'], feat('messages') && ['messages', 'Messages', 'mail']]],
  ['Business', [feat('maintenance') && ['maintenance', 'Maintenance', 'tool'], isMgr && ['settings', 'Settings', 'gear']]],
].map(([g, items]) => [g, items.filter(Boolean)]).filter(([, items]) => items.length)

export default function StaffApp() {
  const { user, feat, t, biz, signOut, demo, boot } = useApp()
  const GROUPS = sections(feat, user.role === 'manager', t)
  const ALL = GROUPS.flatMap(([, items]) => items)
  const LABEL = Object.fromEntries(ALL.map(([id, l]) => [id, l]))
  const PHONE_TABS = ['calendar', 'book', 'clients', 'availability']
  // Front desk (doesn't take bookings, not a manager) lands on "Book for a client"; everyone else on the calendar
  const me = boot.staff.find((x) => x.id === user.staffId)
  const nav = useNavStack({ page: me && me.bookable === 0 && user.role !== 'manager' ? 'book' : 'calendar', tab: 'requests' })
  const SHORT = { book: 'Book', availability: 'Hours', clientview: 'Client view' }
  const { page, tab } = nav.cur
  const [compose, setCompose] = useState(null)
  const [more, setMore] = useState(false)
  const go = (id, sub = 'requests') => { setMore(false); nav.go({ page: id, tab: sub }) }
  const goCompose = (preset) => { setCompose(preset); go('messages') }
  const prev = nav.prev
  return (
    <div className="s-shell">
      <nav className="s-nav" aria-label="Main">
        <div className="brand row" style={{ gap: 10 }} title={biz.name}><BizMark biz={biz} size={28} /><span className="ellip">{biz.brand?.appName || biz.name}</span></div>
        {GROUPS.map(([g, items]) => (
          <div key={g || 'top'} className="nav-group">
            {g && <div className="nav-h">{g}</div>}
            {items.map(([id, label, ic]) => <button key={id} className={page === id ? 'on' : ''} onClick={() => go(id)}><Icon n={ic} />{label}</button>)}
          </div>
        ))}
        <div style={{ flex: 1 }} />
        <div className="row" style={{ padding: '8px 10px' }}>
          <Avatar name={user.name} size="sm" />
          <div className="grow"><div className="sm b ellip">{user.name}</div><div className="xs muted">{user.owner ? 'Owner' : user.role === 'manager' ? 'Manager' : cap(t.staff)}</div></div>
          {!demo && <button className="iconbtn" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon n="logout" size={18} /></button>}
        </div>
      </nav>
      <div className="s-main">
        {nav.depth > 0 && prev && (
          <button className="backbar" onClick={nav.back}><Icon n="back" size={18} />Back to {prev.page === 'maintenance' && prev.tab === 'landscaping' ? 'Landscaping' : LABEL[prev.page]}</button>
        )}
        {page === 'dashboard' && <Dashboard go={go} />}
        {page === 'frontdesk' && <FrontDesk />}
        {page === 'calendar' && <Calendar onCompose={goCompose} onLandscaping={() => go('maintenance', 'landscaping')} />}
        {page === 'groupx' && <GroupXPage />}
        {page === 'spa' && <SpaStaff />}
        {page === 'clients' && <Clients />}
        {page === 'availability' && <AvailabilityPage />}
        {page === 'lanes' && <LanesPage />}
        {page === 'book' && <BookForClient mode="book" />}
        {page === 'clientview' && <BookForClient mode="view" />}
        {page === 'settings' && <SettingsPage />}
        {page === 'programs' && <ProgramsPage onCompose={goCompose} />}
        {page === 'maintenance' && <MaintenancePage key={tab} initialTab={tab} />}
        {page === 'messages' && <Messages preset={compose} clearPreset={() => setCompose(null)} />}
        {more && (
          <div className="more-sheet" onClick={() => setMore(false)}>
            <div className="more-in" onClick={(e) => e.stopPropagation()}>
              {ALL.filter(([id]) => !PHONE_TABS.includes(id)).map(([id, label, ic]) => <button key={id} className={page === id ? 'on' : ''} onClick={() => go(id)}><Icon n={ic} size={22} />{label}</button>)}
              {!demo && <button onClick={signOut}><Icon n="logout" size={22} />Sign out</button>}
            </div>
          </div>
        )}
        <nav className="s-tabs" aria-label="Main">
          {PHONE_TABS.map((id) => { const [, label0, ic] = ALL.find((x) => x[0] === id); const label = SHORT[id] || label0; return <button key={id} className={page === id && !more ? 'on' : ''} onClick={() => go(id)}><Icon n={ic} size={22} stroke={1.8} />{label}</button> })}
          <button className={more || !PHONE_TABS.includes(page) ? 'on' : ''} onClick={() => setMore(!more)}><Icon n="list" size={22} stroke={1.8} />More</button>
        </nav>
      </div>
    </div>
  )
}
