import React, { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, TouchableOpacity, View, useWindowDimensions, type ImageStyle, type StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui/Text';

import { C } from '@/lib/theme';
// Full-screen view of an exercise's pictures. Swipe sideways when there is more than one; tap anywhere to close.
export function ImageViewer({ images, start = 0, title, onClose }: { images: string[]; start?: number; title?: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(start);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1" style={{ backgroundColor: 'rgba(4, 8, 15, 0.97)' }}>
        <View className="flex-row items-center px-5" style={{ paddingTop: 48 }}>
          <Text className="text-th-text font-bold text-base flex-1" numberOfLines={1}>
            {title ?? ''}
          </Text>
          <TouchableOpacity onPress={onClose} hitSlop={12} className="w-10 h-10 rounded-full bg-white/10 items-center justify-center">
            <Ionicons name="close" size={22} color={C.text} />
          </TouchableOpacity>
        </View>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start * width, y: 0 }}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {images.map((uri) => (
            <Pressable key={uri} onPress={onClose} style={{ width, height: height - 160 }} className="items-center justify-center">
              <Image source={{ uri }} style={{ width: width - 24, height: height - 220 }} resizeMode="contain" />
            </Pressable>
          ))}
        </ScrollView>
        {images.length > 1 ? (
          <View className="flex-row justify-center gap-2 pb-10">
            {images.map((uri, i) => (
              <View key={uri} className={`w-2 h-2 rounded-full ${i === index ? 'bg-th-accent' : 'bg-white/25'}`} />
            ))}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

// A small exercise picture that opens the full-screen view when tapped
export function ZoomableImage({ uri, title, className, style }: { uri: string; title?: string; className?: string; style?: StyleProp<ImageStyle> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={4}>
        <Image source={{ uri }} className={className} style={style} resizeMode="cover" />
        <View className="absolute right-1 bottom-1 w-5 h-5 rounded-full bg-black/55 items-center justify-center">
          <Ionicons name="expand-outline" size={11} color={C.text} />
        </View>
      </Pressable>
      {open ? <ImageViewer images={[uri]} title={title} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
