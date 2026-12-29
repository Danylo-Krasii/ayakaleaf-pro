import { pipeline } from 'node:stream/promises'
import { expressify } from '@overleaf/promise-utils'
import { z, zz, parseReq } from '@overleaf/validation-tools'
import { RateLimiter } from '../../../../app/src/infrastructure/RateLimiter.mjs'
import AuthenticationController from '../../../../app/src/Features/Authentication/AuthenticationController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'
import RateLimiterMiddleware from '../../../../app/src/Features/Security/RateLimiterMiddleware.mjs'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'
import HistoryPdfManager from './HistoryPdfManager.mjs'

const RESPONSE_TIMEOUT_MS = 10 * 60 * 1000

const rateLimiter = new RateLimiter('history-pdf', {
  points: 60,
  duration: 10 * 60,
})

const historyPdfSchema = z.object({
  params: z.object({
    Project_id: zz.objectId(),
    side: z.enum(['before', 'after']),
  }),
  query: z.object({
    from: z.coerce.number().int().min(0),
    to: z.coerce.number().int().min(0),
    only: z
      .string()
      .regex(/^\d+-\d+(,\d+-\d+)*$/)
      .optional(),
  }),
})

async function getPdf(req, res) {
  const { params, query } = parseReq(req, historyPdfSchema)
  res.setTimeout(RESPONSE_TIMEOUT_MS)

  const abortController = new AbortController()
  res.on('close', () => abortController.abort())

  const { status, stream } = await HistoryPdfManager.compileVersion(
    params.Project_id,
    SessionManager.getLoggedInUserId(req.session),
    params.side,
    query,
    abortController.signal
  )
  if (abortController.signal.aborted) {
    stream?.destroy()
    return
  }
  if (!stream) {
    return res.status(422).json({ status })
  }
  res.contentType('application/pdf')
  res.setHeader('Cache-Control', 'private, max-age=3600')
  await pipeline(stream, res)
}

export default {
  apply(webRouter) {
    webRouter.get(
      '/project/:Project_id/history-pdf/:side',
      AuthenticationController.requireLogin(),
      AuthorizationMiddleware.blockRestrictedUserFromProject,
      AuthorizationMiddleware.ensureUserCanReadProject,
      RateLimiterMiddleware.rateLimit(rateLimiter),
      expressify(getPdf)
    )
  },
}
