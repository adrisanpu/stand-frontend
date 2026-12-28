import { useContext } from 'react'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import ParticipantPhonePreview from './ParticipantPhonePreview'
import { VisualAssetsContext, VisualScenarioContext } from '../../games/visualScenario'

it('provides selected scene and asset artwork to mobile stage previews', () => {
  const scenario = { id: 'a'.repeat(32), url: 'https://assets.test/scene.png' }
  const assets = {
    scenery: { id: 'b'.repeat(32), url: 'https://assets.test/scenery.png', contentType: 'image/png' as const },
  }
  function Probe() {
    const selectedScenario = useContext(VisualScenarioContext)
    const selectedAssets = useContext(VisualAssetsContext)
    return <div data-testid="scene" data-scenario={selectedScenario?.id} data-scenery={selectedAssets.scenery?.id} />
  }

  render(
    <ParticipantPhonePreview
      gameType="EMPAREJA2"
      screen="play"
      mode="stage"
      gameStyle={{ scenario: 'ivory', assets: 'cards' }}
      visualScenario={scenario}
      visualAssets={assets}
    >
      <Probe />
    </ParticipantPhonePreview>,
  )

  expect(screen.getByTestId('scene')).toHaveAttribute('data-scenario', scenario.id)
  expect(screen.getByTestId('scene')).toHaveAttribute('data-scenery', assets.scenery.id)
  expect(document.querySelector('.play-shell')).toHaveAttribute('data-scenario', 'ivory')
  expect(document.querySelector('.play-shell')).toHaveAttribute('data-assets', 'cards')
})
