import React from 'react';
import { Linking, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenHeader } from '@/components/ScreenHeader';

import { C } from '@/lib/theme';
function Link({ label, url }: { label: string; url: string }) {
  return (
    <TouchableOpacity onPress={() => Linking.openURL(url)} activeOpacity={0.7} className="flex-row items-center mt-3 self-start">
      <Ionicons name="open-outline" size={16} color={C.accent} />
      <Text className="text-th-accent font-semibold ml-2">{label}</Text>
    </TouchableOpacity>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="bg-th-card border border-th-line rounded-3xl p-5 mb-4">
      <Text className="text-th-text text-lg font-bold mb-2">{title}</Text>
      {children}
    </View>
  );
}

export default function DataSources() {
  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Data sources" />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }}>
        <Text className="text-th-muted mb-5">The food data in Repsy comes from these open datasets.</Text>

        <Card title="USDA FoodData Central">
          <Text className="text-th-text2 leading-5">
            Basic foods, cooked foods and household portion sizes come from the U.S. Department of Agriculture's FoodData Central (Foundation Foods, SR Legacy and FNDDS). This data is in the public domain (CC0).
          </Text>
          <Link label="fdc.nal.usda.gov" url="https://fdc.nal.usda.gov" />
        </Card>

        <Card title="Open Food Facts">
          <Text className="text-th-text2 leading-5">
            Packaged products and barcodes come from Open Food Facts, a database built by volunteers around the world. © Open Food Facts contributors. The data is available under the Open Database Licence (ODbL).
          </Text>
          <Link label="world.openfoodfacts.org" url="https://world.openfoodfacts.org" />
          <Link label="Open Database Licence (ODbL)" url="https://opendatacommons.org/licenses/odbl/1-0/" />
        </Card>

        <Card title="Your own foods">
          <Text className="text-th-text2 leading-5">Foods you create are private. Only you can see and use them, and they are never added to the shared database.</Text>
        </Card>

        <Text className="text-th-dim text-xs leading-4">Nutrition values are estimates and can differ between brands, batches and cooking methods. They are not medical or dietary advice.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}