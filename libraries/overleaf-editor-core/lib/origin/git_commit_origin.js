// @ts-check

'use strict'

const assert = require('check-types').assert

const Origin = require('.')

/**
 * @import { RawGitCommitOrigin } from '../types'
 */

class GitCommitOrigin extends Origin {
  /**
   * @param {string} commit
   * @param {string} author
   * @param {string} message
   * @param {string} [historyClientId] see {@link Origin}
   */
  constructor(commit, author, message, historyClientId) {
    assert.string(commit, 'GitCommitOrigin: bad commit')
    assert.string(author, 'GitCommitOrigin: bad author')
    assert.string(message, 'GitCommitOrigin: bad message')

    super(GitCommitOrigin.KIND, historyClientId)
    this.commit = commit
    this.author = author
    this.message = message
  }

  /**
   * @param {RawGitCommitOrigin} raw
   * @return {GitCommitOrigin}
   */
  static fromRaw(raw) {
    return new GitCommitOrigin(
      raw.commit,
      raw.author,
      raw.message,
      raw.historyClientId
    )
  }

  /** @inheritdoc */
  toRaw() {
    return {
      ...super.toRaw(),
      commit: this.commit,
      author: this.author,
      message: this.message,
    }
  }
}

/** @type {'git-commit'} */
GitCommitOrigin.KIND = 'git-commit'

module.exports = GitCommitOrigin
