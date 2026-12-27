import { useState } from 'react'
import { Morph } from './Morph'

export const onHomeScreen = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
/** Chrome, Google, Instagram and so on. Their menus are different, so Safari has to come first. */
const notSafari = () => /CriOS|FxiOS|EdgiOS|GSA|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|Line\//.test(navigator.userAgent) || !/Safari\//.test(navigator.userAgent)

const Share = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8.5 9.5H6a1.6 1.6 0 0 0-1.6 1.6v8A1.6 1.6 0 0 0 6 20.7h12a1.6 1.6 0 0 0 1.6-1.6v-8A1.6 1.6 0 0 0 18 9.5h-2.5M12 14.8V3.3M8.4 6.7L12 3.2l3.6 3.5" />
  </svg>
)
const Boxed = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="M12 8v8M8 12h8" />
  </svg>
)
const Icon = ({ size }: { size: number }) => <img src={`${import.meta.env.BASE_URL}icon-192.png`} width={size} height={size} alt="" />

function Steps() {
  const [copied, setCopied] = useState(false)
  const elsewhere = notSafari()
  const copy = (
    <button type="button" className="second gap" onClick={() => void navigator.clipboard?.writeText(location.origin + location.pathname).then(() => setCopied(true), () => {})}>{copied ? 'Copied. Now paste it in Safari' : 'Copy the link for Safari'}</button>
  )
  return (
    <>
      {elsewhere && <><p className="lead"><b>Open this in Safari first.</b> You&rsquo;re in another app right now, and only Safari does this part well.</p>{copy}</>}
      <ol className="install-steps">
        <li>
          <p>Tap <b>&bull;&bull;&bull;</b> beside the address, then tap <b>Share</b>.</p>
          <div className="shot" aria-hidden="true">
            <div className="shot-menu"><span className="is-it"><Share />Share</span><span className="blur" /><span className="blur is-short" /></div>
            <div className="shot-bar"><i /><span>money-tracker</span><i className="is-it">&bull;&bull;&bull;</i></div>
          </div>
          <p className="hint">Already see the Share button? Just tap that.</p>
        </li>
        <li>
          <p>Scroll down and tap <b>Add to Home Screen</b>.</p>
          <div className="shot" aria-hidden="true">
            <div className="shot-list"><span className="blur" /><span className="is-it">Add to Home Screen<Boxed /></span><span className="blur is-short" /></div>
          </div>
          <p className="hint">Not there? Go to the very bottom, tap Edit Actions, and add it.</p>
        </li>
        <li>
          <p>Leave <b>Open as Web App</b> on and tap <b>Add</b>.</p>
          <div className="shot" aria-hidden="true">
            <div className="shot-top"><span className="blur is-short" /><em className="is-it">Add</em></div>
            <div className="shot-list"><span className="is-name"><Icon size={34} />Money Tracker</span><span>Open as Web App<b className="switch" /></span></div>
          </div>
        </li>
        <li>
          <p>Open it from your home screen from now on.</p>
          <div className="shot is-home" aria-hidden="true">
            {[0, 1, 2, 3].map((n) => (n === 2 ? <span key={n} className="app"><Icon size={52} />Money</span> : <span key={n} className="app"><i /></span>))}
          </div>
        </li>
      </ol>
      {!elsewhere && <p className="hint">No address bar at the bottom? Then this opened inside another app. Tap the compass to go to Safari.</p>}
    </>
  )
}

/** The first thing an iPhone sees in the browser. Safari and home screen apps are kept apart, so numbers typed here would not come along. */
export function InstallFirst({ onSkip }: { onSkip: () => void }) {
  return (
    <main className="setup">
      <div className="setup-form install">
        <h1>Turn this into an app</h1>
        <p className="lead">It takes about 20 seconds. Do it before you type anything in, because numbers typed in Safari don&rsquo;t move over.</p>
        <Steps />
        <button type="button" className="text-button" onClick={onSkip}>Use it in Safari instead</button>
      </div>
    </main>
  )
}

export function Install({ from, onClose, onLeave }: { from: () => HTMLElement | null; onClose: () => void; onLeave: () => void }) {
  return (
    <Morph title="Turn this into an app" from={from} onClose={onClose} onLeave={onLeave}>
      {() => (
        <div className="scroll install" tabIndex={0}>
          <p className="lead">The app on your home screen starts fresh, so you&rsquo;ll set your limit once more there.</p>
          <Steps />
        </div>
      )}
    </Morph>
  )
}
