import { router } from 'expo-router';

import { AppButton } from '../../components/ui/AppButton';
import { AppScreen } from '../../components/ui/AppScreen';
import { EmptyState } from '../../components/ui/EmptyState';

export function AccessDeniedScreen() {
  return (
    <AppScreen centered>
      <EmptyState
        title="Yetki gerekli"
        description="Bu alan mevcut kullanici rolu icin kapali. Sadece goreviniz icin gerekli ekranlar acik tutulur."
        action={<AppButton label="Ana Sayfaya Don" onPress={() => router.replace('/')} />}
      />
    </AppScreen>
  );
}
