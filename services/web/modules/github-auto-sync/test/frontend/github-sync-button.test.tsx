import { expect } from 'chai'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import fetchMock from 'fetch-mock'
import { EditorProviders } from '../../../../test/frontend/helpers/editor-providers'
import GitHubSyncButton from '@modules/github-auto-sync/frontend/js/components/github-sync-button'

const url = /github-auto-sync/
const button = () => document.querySelector<HTMLElement>('[data-github-sync]')
const mode = () => button()?.dataset.githubSync

describe('<GitHubSyncButton/>', function () {
  beforeEach(function () {
    fetchMock.removeRoutes().clearHistory()
    fetchMock.get('/system/features', { githubSync: true })
  })

  afterEach(function () {
    cleanup()
    fetchMock.removeRoutes().clearHistory()
  })

  const show = () =>
    render(
      <EditorProviders>
        <GitHubSyncButton />
      </EditorProviders>
    )

  it('stays red after a failed click until a sync succeeds', async function () {
    const state = { linked: true, status: 'clean', commits: 1, edited: false }
    fetchMock.getOnce(url, state).get(url, { ...state, failed: true })
    fetchMock.postOnce(url, 500).post(url, { ...state, commits: 0 })
    show()
    await waitFor(() => expect(mode()).to.equal('news'))
    fireEvent.click(button()!)
    await waitFor(() => expect(fetchMock.callHistory.calls(url)).to.have.length(3))
    await waitFor(() => expect(mode()).to.equal('error'))
    fetchMock.removeRoutes()
    fetchMock.get(url, { ...state, commits: 0 }).post(url, { ...state, commits: 0 })
    fireEvent.click(button()!)
    await waitFor(() => expect(mode()).to.equal('synced'))
  })

  it('shows a project whose status check fails', async function () {
    fetchMock.get(url, { linked: true, failed: true })
    show()
    await waitFor(() => expect(mode()).to.equal('error'))
  })
})
