import Settings from '@overleaf/settings'
import LoginRegisterRouter from './app/src/LoginRegisterRouter.mjs'

if (
  process.env.OVERLEAF_ALLOW_PUBLIC_REGISTRATION === 'true' &&
  process.env.OVERLEAF_ALLOW_UNCONFIRMED_EMAILS !== 'true'
) {
  throw new Error(
    'OVERLEAF_ALLOW_PUBLIC_REGISTRATION=true lets people register addresses that they do not own and receive the invitations for them. Name the email domains instead, for example @example.com'
  )
}

// reCAPTCHA v2 (invisible) on login, register and password reset.
// CaptchaMiddleware and the views read Settings.recaptcha, which CE ships
// without keys and with every action disabled.
if (process.env.RECAPTCHA_SITE_KEY) {
  Settings.recaptcha.siteKey = process.env.RECAPTCHA_SITE_KEY
  Settings.recaptcha.secretKey = process.env.RECAPTCHA_SECRET_KEY
  Settings.recaptcha.disabled.login = false
  Settings.recaptcha.disabled.register = false
  Settings.recaptcha.disabled.passwordReset = false
}

let RegisterModule = {
  router: LoginRegisterRouter,
}

export default RegisterModule
