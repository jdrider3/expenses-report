import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Tabs } from './Tabs'

const TABS = [{ id: 'uno', label: 'Uno' }, { id: 'dos', label: 'Dos' }] as const

function Host() {
  const [tab, setTab] = useState<'uno' | 'dos'>('uno')
  return <Tabs label="Secciones" tabs={TABS} selected={tab} panelId="panel" onSelect={setTab} />
}

describe('Tabs', () => {
  it('selects by tap and by arrow keys, around both ends', async () => {
    render(<Host />)
    const tab = (name: string) => screen.getByRole('tab', { name })
    await userEvent.click(tab('Dos'))
    expect(tab('Dos')).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowRight}')
    expect(tab('Uno')).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}x')
    expect(tab('Dos')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Uno')).toHaveAttribute('tabindex', '-1')
  })
})
