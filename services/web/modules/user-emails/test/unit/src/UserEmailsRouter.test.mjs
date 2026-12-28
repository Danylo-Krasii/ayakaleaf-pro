import { beforeEach, describe, expect, it, vi } from 'vitest'

const modulePath = '../../../app/src/UserEmailsRouter.mjs'
const core = '../../../../../app/src'

describe('UserEmailsRouter', function () {
  beforeEach(async function (ctx) {
    ctx.forbidden = vi.fn()
    vi.doMock(
      `${core}/Features/Authentication/AuthenticationController.mjs`,
      () => ({ default: { requireLogin: () => 'requireLogin' } })
    )
    vi.doMock(`${core}/Features/Authentication/SessionManager.mjs`, () => ({
      default: { getSessionUser: session => session.user },
    }))
    vi.doMock(`${core}/Features/Captcha/CaptchaMiddleware.mjs`, () => ({
      default: {},
    }))
    vi.doMock(`${core}/Features/Errors/HttpErrorHandler.mjs`, () => ({
      default: { forbidden: ctx.forbidden },
    }))
    vi.doMock(`${core}/Features/Security/RateLimiterMiddleware.mjs`, () => ({
      default: {},
    }))
    vi.doMock(`${core}/Features/User/UserEmailsController.mjs`, () => ({
      default: {},
    }))
    vi.doMock(`${core}/infrastructure/RateLimiter.mjs`, () => ({
      RateLimiter: class {},
    }))
    vi.doMock('@overleaf/settings', () => ({ default: {} }))

    const { default: UserEmailsRouter } = await import(modulePath)
    let handler
    UserEmailsRouter.apply({
      post: (path, ...handlers) => {
        expect(path).to.equal('/user/settings')
        expect(handlers[0]).to.equal('requireLogin')
        handler = handlers[1]
      },
    })
    ctx.post = (body, externalLogin = false) => {
      const next = vi.fn()
      const req = {
        body,
        session: { user: { email: 'me@example.com' } },
        externalAuthenticationSystemUsed: () => externalLogin,
      }
      handler(req, {}, next)
      return next.mock.calls.length === 1
    }
  })

  it('refuses a new address, also on a site without a mail server', function (ctx) {
    for (const email of ['other@example.com', ['me@example.com'], '']) {
      const body = { email }
      expect(ctx.post(body)).to.equal(false)
      expect(body).to.deep.equal({})
    }
    expect(ctx.forbidden).toHaveBeenCalledTimes(3)
  })

  it('saves the other settings without the address', function (ctx) {
    const body = { email: 'me@example.com', first_name: 'Ada' }
    expect(ctx.post(body)).to.equal(true)
    expect(body).to.deep.equal({ first_name: 'Ada' })
  })

  it('ignores the address with an external login', function (ctx) {
    const body = { email: 'other@example.com' }
    expect(ctx.post(body, true)).to.equal(true)
    expect(body).to.deep.equal({})
  })
})
