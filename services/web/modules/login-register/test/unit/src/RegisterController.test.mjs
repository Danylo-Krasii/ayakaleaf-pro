import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const core = '../../../../../app/src'

describe('RegisterController', function () {
  beforeEach(async function (ctx) {
    vi.resetModules()
    vi.stubEnv('OVERLEAF_ALLOW_PUBLIC_REGISTRATION', '@example.com')
    ctx.sendActivationEmail = vi.fn((email, callback) => callback(null, { _id: 'new' }))
    ctx.used = {}
    vi.doMock(`${core}/Features/User/UserRegistrationHandler.mjs`, () => ({
      default: { registerNewUserAndSendActivationEmail: ctx.sendActivationEmail },
    }))
    vi.doMock(`${core}/Features/Authentication/AuthenticationManager.mjs`, () => ({
      default: { validateEmail: () => null },
    }))
    vi.doMock(`${core}/Features/Authentication/HaveIBeenPwned.mjs`, () => ({ default: {} }))
    vi.doMock(`${core}/Features/User/UserAuditLogHandler.mjs`, () => ({ default: {} }))
    vi.doMock(`${core}/Features/User/UserGetter.mjs`, () => ({
      default: { promises: { getUserByAnyEmail: async () => ({ _id: 'existing' }) } },
    }))
    vi.doMock(`${core}/models/User.mjs`, () => ({ User: {} }))
    vi.doMock(`${core}/infrastructure/RateLimiter.mjs`, () => ({
      RateLimiter: class {
        constructor(name, { points }) {
          this.points = points
        }

        async consume(key) {
          ctx.used[key] = (ctx.used[key] ?? 0) + 1
          if (ctx.used[key] > this.points) throw { msBeforeNext: 1000 }
        }
      },
    }))
    const { default: RegisterController } = await import('../../../app/src/RegisterController.mjs')
    ctx.register = async email => {
      const res = { status: vi.fn(() => res), json: vi.fn(() => res) }
      await RegisterController.registerWithEmail({ body: { email } }, res, vi.fn())
      return res.status.mock.calls[0][0]
    }
  })

  afterEach(function () {
    vi.unstubAllEnvs()
  })

  it('sends at most three activation emails to one mailbox', async function (ctx) {
    for (const email of ['ada@example.com', ' Ada@Example.com', 'ada+1@example.com']) {
      expect(await ctx.register(email)).to.equal(200)
    }
    for (const email of ['ada@example.com', 'ada+2@example.com']) {
      expect(await ctx.register(email)).to.equal(429)
    }
    expect(ctx.sendActivationEmail).toHaveBeenCalledTimes(3)
    expect(await ctx.register('grace@example.com')).to.equal(200)
  })

  it('does not start with a sign-up that skips the email check', async function () {
    vi.doMock('../../../app/src/LoginRegisterRouter.mjs', () => ({ default: {} }))
    vi.doMock('@overleaf/settings', () => ({ default: {} }))
    vi.stubEnv('OVERLEAF_ALLOW_PUBLIC_REGISTRATION', 'true')
    await expect(import('../../../index.mjs')).to.be.rejectedWith('OVERLEAF_ALLOW_PUBLIC_REGISTRATION')
    vi.stubEnv('OVERLEAF_ALLOW_PUBLIC_REGISTRATION', '@example.com')
    vi.resetModules()
    expect((await import('../../../index.mjs')).default).to.have.property('router')
  })
})
