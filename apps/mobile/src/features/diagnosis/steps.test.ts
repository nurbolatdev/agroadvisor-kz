import { stepStates } from './steps'

describe('analysis steps', () => {
  it('shows the photo preparation first', () => {
    expect(stepStates('preparing')).toEqual({
      prepare: 'current',
      analyze: 'pending',
      done: 'pending',
    })
  })

  it('shows one combined step while the request is in flight, and keeps it after a failure', () => {
    const waiting = { prepare: 'done', analyze: 'current', done: 'pending' }
    expect(stepStates('sending')).toEqual(waiting)
    expect(stepStates('failed')).toEqual(waiting)
  })

  it('shows everything done at the end', () => {
    expect(stepStates('done')).toEqual({ prepare: 'done', analyze: 'done', done: 'done' })
  })
})
