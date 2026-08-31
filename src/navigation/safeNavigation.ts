import { router } from 'expo-router';

import { routes } from '../constants/routes';

type ReplaceTarget = Parameters<typeof router.replace>[0];

export function navigateBackOrReplace(fallback: ReplaceTarget = routes.home): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace(fallback);
}
