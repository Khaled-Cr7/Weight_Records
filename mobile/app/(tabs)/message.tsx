import { View, ScrollView } from 'react-native';
import { Text } from '@/components/ui/Text';
import React from 'react'
import { icons } from '@/constants/icons'
import { Image } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import AppIcon from "@/components/AppIcon"

const message = () => {
  return (
    <SafeAreaView className ="flex-1 bg-primary">
          <ScrollView className="px-5 flex-1" 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            minHeight: '100%',
            paddingBottom: 10,
          }}
          >
            <AppIcon page= "message"/>
          </ScrollView>
    </SafeAreaView>
  )
}

export default message