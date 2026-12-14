import { describe, expect, it, rs } from '@rstest/core'
import { act, render, screen } from '@testing-library/react'

import { createStore } from '#/lib/store'
import { useStore } from '#/lib/useStore'

describe('createStore', () => {
  it('notifies subscribers only when state changes', () => {
    const store = createStore({ count: 0 })
    const listener = rs.fn()
    const unsubscribe = store.subscribe(listener)

    store.setState(store.getState())
    expect(listener).not.toHaveBeenCalled()

    store.setState((prev) => ({ count: prev.count + 1 }))
    expect(store.getState()).toEqual({ count: 1 })
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    store.setState({ count: 2 })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('useStore', () => {
  it('re-renders only when the selected slice changes', () => {
    const store = createStore({ count: 0, label: 'a' })
    const onRender = rs.fn()

    function Count() {
      const count = useStore(store, (state) => state.count)
      onRender()
      return <p>{count}</p>
    }

    render(<Count />)
    expect(screen.getByText('0').textContent).toBe('0')
    const initialRenders = onRender.mock.calls.length

    act(() => {
      store.setState((previous) => ({ ...previous, label: 'b' }))
    })
    expect(onRender).toHaveBeenCalledTimes(initialRenders)

    act(() => {
      store.setState((previous) => ({ ...previous, count: 1 }))
    })
    expect(screen.getByText('1').textContent).toBe('1')
  })
})
