let router

if (process.env.GITHUB_SYNC_ENABLED?.toLowerCase() === 'true') {
  router = (await import('./app/src/AutoSyncRouter.mjs')).default
}

export default { router, dependencies: ['github-sync'] }
