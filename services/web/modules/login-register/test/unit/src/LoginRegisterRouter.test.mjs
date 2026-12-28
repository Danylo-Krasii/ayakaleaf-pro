import { beforeEach, describe, expect, it, vi } from 'vitest'

const modulePath = '../../../app/src/LoginRegisterRouter.mjs'
const core = '../../../../../app/src'

describe('LoginRegisterRouter', function () {
  beforeEach(async function (ctx) {
    vi.doMock(
      `${core}/Features/Authentication/AuthenticationController.mjs`,
      () => ({
        default: {
          addEndpointToLoginWhitelist: vi.fn(),
          getRedirectFromSession: vi.fn(),
          setRedirectInSession: () => new URL('//', 'http://localhost'),
        },
      })
    )
    vi.doMock(`${core}/Features/Security/RateLimiterMiddleware.mjs`, () => ({
      default: {},
    }))
    vi.doMock(`${core}/Features/Captcha/CaptchaMiddleware.mjs`, () => ({
      default: {},
    }))
    vi.doMock(`${core}/infrastructure/RateLimiter.mjs`, () => ({
      RateLimiter: class {},
    }))
    vi.doMock('../../../app/src/RegisterController.mjs', () => ({
      default: {},
    }))
    vi.doMock('@overleaf/settings', () => ({
      default: { ldap: { enable: true } },
    }))

    ctx.routes = {}
    const { default: LoginRegisterRouter } = await import(modulePath)
    LoginRegisterRouter.apply({
      stack: [],
      get: (path, handler) => {
        ctx.routes[path] = handler
      },
    })
  })

  for (const path of ['/login', '/ldap/login']) {
    it(`passes the error of a bad redirect on ${path} to express`, async function (ctx) {
      const next = vi.fn()
      await ctx.routes[path]({ query: { redir: '//' } }, {}, next)
      await vi.waitFor(() => expect(next).toHaveBeenCalledOnce())
      expect(next.mock.calls[0][0].code).to.equal('ERR_INVALID_URL')
    })
  }
})
