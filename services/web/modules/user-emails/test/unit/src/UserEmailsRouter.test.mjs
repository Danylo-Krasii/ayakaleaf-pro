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
      default: { getLoggedInUserId: session => session.user._id },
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
    vi.doMock(`${core}/Features/User/UserGetter.mjs`, () => ({
      default: {
        promises: {
          getUserEmail: async id => (id === 'my-id' ? 'me@example.com' : null),
        },
      },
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
    ctx.post = async (body, externalLogin = false) => {
      const next = vi.fn()
      const req = {
        body,
        session: { user: { _id: 'my-id', email: 'before@example.com' } },
        externalAuthenticationSystemUsed: () => externalLogin,
      }
      await handler(req, {}, next)
      return next.mock.calls.length === 1 && next.mock.calls[0].length === 0
    }
  })

  it('refuses a new address, also on a site without a mail server', async function (ctx) {
    for (const email of [
      'other@example.com',
      'before@example.com',
      ['me@example.com'],
      '',
    ]) {
      const body = { email }
      expect(await ctx.post(body)).to.equal(false)
      expect(body).to.deep.equal({})
    }
    expect(ctx.forbidden).toHaveBeenCalledTimes(4)
  })

  it('ignores an address that is hidden in the prototype', async function (ctx) {
    const body = JSON.parse('{"__proto__":{"email":"other@example.com"},"first_name":"Ada"}')
    expect(await ctx.post(body)).to.equal(true)
    expect(Object.assign({}, body).email).to.equal(undefined)
  })

  it('saves the other settings without the address', async function (ctx) {
    for (const email of ['me@example.com', ' Me@Example.com']) {
      const body = { email, first_name: 'Ada' }
      expect(await ctx.post(body)).to.equal(true)
      expect(body).to.deep.equal({ first_name: 'Ada' })
    }
  })

  it('ignores the address with an external login', async function (ctx) {
    const body = { email: 'other@example.com' }
    expect(await ctx.post(body, true)).to.equal(true)
    expect(body).to.deep.equal({})
  })
})
