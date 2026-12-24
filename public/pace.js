// Only a graded decision can start the clock. A new deal or a new action
// always leaves the trainer waiting for the player.
const speeds = {
  fast: [900, 1600, 2200],
  normal: [2200, 4000, 4600],
  slow: [6000, 8500, 9000],
  off: [0, 0, 0],
}
export function delayFor(pace, mistake, showdown) {
  const times = Object.hasOwn(speeds, pace) ? speeds[pace] : speeds.normal
  return times[showdown ? 2 : mistake ? 1 : 0]
}

export function paceMenu(pace = "normal") {
  const options = Object.keys(speeds).map(
    (speed) =>
      `<button data-do="pace-${speed}" aria-pressed="${speed === pace}">${speed[0].toUpperCase() + speed.slice(1)}</button>`,
  )
  return `<div class="pace-menu"><strong>Auto-advance</strong>
    <div class="sixchoices" role="group" aria-label="Auto-advance speed">${options.join("")}</div>
    <p>Move to the next decision or hand after feedback. Pause with the timer or press P. Choose Off to continue manually.</p></div>`
}

export function clockButton() {
  return `<button class="pace-clock" data-do="hold" aria-label="Pause auto-advance" title="Pause auto-advance (P)">
    <svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="20" cy="20" r="17" opacity=".24"/>
      <circle class="remaining" cx="20" cy="20" r="17" pathLength="100" stroke-dasharray="100" transform="rotate(-90 20 20)"/>
      <path class="hold" d="M17 14v12m6-12v12" stroke-width="3.5"/>
      <path class="continue" d="M16 13l11 7-11 7z" stroke="none" fill="currentColor"/>
    </svg></button>`
}

// Tear down old callbacks synchronously, before an async solve or a render.
// Returning from a dialog or a background tab gives a fresh reading interval.
export function createClock(onNext, timers = globalThis) {
  let pending
  function cancel() {
    if (!pending) return
    timers.clearTimeout(pending.id)
    pending = undefined
  }
  function start(ms) {
    cancel()
    if (!ms) return
    const ticket = {}
    pending = ticket
    ticket.id = timers.setTimeout(() => {
      if (pending !== ticket) return
      pending = undefined
      onNext()
    }, ms)
  }
  return { start, cancel }
}
