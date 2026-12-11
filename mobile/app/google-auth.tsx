import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/store/auth';

// Google sign-in returns to the app on this address. The sign-in button finishes the work,
// so this screen only shows a spinner for the moment it is open.
export default function GoogleAuthReturn() {
  const status = useAuth((state) => state.status);
  useEffect(() => {
    if (status === 'signedIn') router.replace('/');
  }, [status]);

  return (
    <View className="flex-1 items-center justify-center bg-[#0B1422]">
      <ActivityIndicator color="#8CB5EC" />
    </View>
  );
}
