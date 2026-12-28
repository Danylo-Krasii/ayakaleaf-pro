import { expressify } from '@overleaf/promise-utils'
import AuthenticationController from '../../../../app/src/Features/Authentication/AuthenticationController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'
import AutoSyncManager from './AutoSyncManager.mjs'

export default {
  apply(webRouter) {
    webRouter.get(
      '/project/:project_id/github-auto-sync',
      AuthenticationController.requireLogin(),
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      expressify(async (req, res) => {
        res.json(await AutoSyncManager.getStatus(req.params.project_id))
      })
    )

    webRouter.post(
      '/project/:project_id/github-auto-sync',
      AuthenticationController.requireLogin(),
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      expressify(async (req, res) => {
        res.json(await AutoSyncManager.syncNow(req.params.project_id))
      })
    )

    // web and web-api both load the modules: only one of them runs the timer
    if (process.env.ENABLED_SERVICES === 'web') AutoSyncManager.start()
  },
}
