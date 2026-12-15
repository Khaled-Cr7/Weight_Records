import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { FoodService } from '@/services/foodService';
import { ApiError } from '@/lib/api';

import { C } from '@/lib/theme';
type State = { kind: 'scanning' } | { kind: 'looking' } | { kind: 'error'; message: string; notFound: boolean };

export default function BarcodeScan() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' ? params.date : '';
  const meal = typeof params.meal === 'string' ? params.meal : '';

  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [state, setState] = useState<State>({ kind: 'scanning' });
  const busy = useRef(false); // the camera reports the same barcode many times a second

  const onScanned = async ({ data }: { data: string }) => {
    if (busy.current) return;
    busy.current = true;
    setState({ kind: 'looking' });
    try {
      const food = await FoodService.barcode(data.trim());
      router.replace({ pathname: '/food-add', params: { kind: 'FOOD', id: food.id, date, meal } } as any);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setState({
        kind: 'error',
        notFound: status === 404,
        message: e instanceof ApiError ? e.message : 'Something went wrong. Try again.',
      });
    }
  };

  const scanAgain = () => {
    busy.current = false;
    setState({ kind: 'scanning' });
  };

  const createFood = () => router.replace({ pathname: '/custom-food', params: { date, meal } } as any);

  let body: React.ReactNode;
  if (!permission) {
    body = <ActivityIndicator color={C.accent} className="mt-10" />;
  } else if (!permission.granted) {
    body = (
      <View className="flex-1 items-center justify-center px-8">
        <Ionicons name="camera-outline" size={48} color={C.accent} />
        <Text className="text-th-text text-xl font-bold mt-4 text-center">Camera access needed</Text>
        <Text className="text-th-muted text-center mt-2">Repsy uses the camera only to read food barcodes. Nothing is recorded or saved.</Text>
        <TouchableOpacity
          onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
          activeOpacity={0.85}
          className="mt-6 bg-th-primary px-6 py-3.5 rounded-full"
        >
          <Text className="text-th-ink font-bold">{permission.canAskAgain ? 'Allow camera' : 'Open settings'}</Text>
        </TouchableOpacity>
      </View>
    );
  } else {
    body = (
      <View className="flex-1 mx-5 mt-4 mb-5 rounded-3xl overflow-hidden bg-black">
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={state.kind === 'scanning' ? onScanned : undefined}
        />

        <View style={StyleSheet.absoluteFill} pointerEvents="none" className="items-center justify-center">
          <View style={{ width: '78%', height: 150, borderWidth: 3, borderColor: C.accent, borderRadius: 20 }} />
          <Text className="text-white font-semibold mt-5" style={{ textShadowColor: '#000', textShadowRadius: 6 }}>
            Point the camera at a barcode
          </Text>
        </View>

        <TouchableOpacity onPress={() => setTorch(!torch)} activeOpacity={0.8} className="absolute top-4 right-4 w-11 h-11 rounded-full bg-black/60 items-center justify-center">
          <Ionicons name={torch ? 'flash' : 'flash-outline'} size={22} color="#FFFFFF" />
        </TouchableOpacity>

        {state.kind !== 'scanning' ? (
          <View className="absolute left-4 right-4 bottom-4 bg-th-card border border-th-line rounded-3xl p-5">
            {state.kind === 'looking' ? (
              <View className="flex-row items-center">
                <ActivityIndicator color={C.accent} />
                <Text className="text-th-text font-semibold ml-3">Looking up the product…</Text>
              </View>
            ) : (
              <>
                <Text className="text-th-text font-bold text-base">{state.notFound ? 'Not in our data' : 'Could not look it up'}</Text>
                <Text className="text-th-muted mt-1">{state.message}</Text>
                <View className="flex-row mt-4">
                  <TouchableOpacity onPress={scanAgain} activeOpacity={0.85} className="bg-th-primary px-5 py-3 rounded-full">
                    <Text className="text-th-ink font-bold">Scan again</Text>
                  </TouchableOpacity>
                  {state.notFound ? (
                    <TouchableOpacity onPress={createFood} activeOpacity={0.85} className="bg-th-card2 border border-th-line2 px-5 py-3 rounded-full ml-2">
                      <Text className="text-th-text2 font-bold">Create it yourself</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </>
            )}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Scan barcode" />
      {body}
    </SafeAreaView>
  );
}