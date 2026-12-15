import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { ScreenHeader } from '@/components/ScreenHeader';
import { AVATAR_KEYS, Avatar, PICTURE_AVATARS, PICTURE_KEYS, avatarColor, isPhotoKey } from '@/components/Avatar';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/store/auth';
import { SocialService } from '@/services/socialService';
import { LeaderboardService } from '@/services/leaderboardService';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
export default function ProfileEdit() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const patchUser = useAuth((state) => state.patchUser);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatarKey, setAvatarKey] = useState(user?.avatarKey ?? 'a1');
  const [saving, setSaving] = useState(false);
  // A picture chosen from the gallery, uploaded when the profile is saved
  const [photo, setPhoto] = useState<{ uri: string; base64: string; mime: 'image/jpeg' | 'image/png' } | null>(null);
  const [onBoards, setOnBoards] = useState(true);
  const [savedOnBoards, setSavedOnBoards] = useState(true);
  const [saved, setSaved] = useState(false);
  const navigation = useNavigation();

  useEffect(() => {
    LeaderboardService.getPrivacy()
      .then((value) => {
        setOnBoards(value);
        setSavedOnBoards(value);
      })
      .catch(() => {});
  }, []);

  // Leaving with unsaved changes (back button, swipe or the phone's back key) asks first
  const changed =
    !!user &&
    (photo !== null ||
      displayName.trim() !== (user.displayName ?? '') ||
      bio.trim() !== (user.bio ?? '') ||
      avatarKey !== (user.avatarKey ?? 'a1') ||
      onBoards !== savedOnBoards);
  usePreventRemove(changed && !saved, ({ data }) => {
    showAlert('Discard changes?', 'Your changes to your profile have not been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  // Go back once the save has gone through (after the leave check has been switched off)
  useEffect(() => {
    if (saved) router.back();
  }, [saved, router]);

  if (!user) return null;

  const pickKey = (key: string) => {
    setPhoto(null);
    setAvatarKey(key);
  };

  const pickPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.4, base64: true });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset?.base64) return;
    if (asset.base64.length > 4_000_000) {
      showAlert('Picture too large', 'Choose a smaller picture, under 3 MB.');
      return;
    }
    setPhoto({ uri: asset.uri, base64: asset.base64, mime: asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg' });
  };

  const save = async () => {
    setSaving(true);
    try {
      let key = avatarKey;
      if (photo) key = (await SocialService.uploadAvatar(photo.base64, photo.mime)).avatarKey ?? key;
      // An uploaded photo keeps its key; only a colour or picture is sent with the other details
      const updated = await SocialService.updateMe({
        displayName: displayName.trim(),
        bio: bio.trim(),
        ...(photo || isPhotoKey(key) ? {} : { avatarKey: key }),
      });
      await LeaderboardService.setPrivacy(onBoards);
      patchUser({ displayName: updated.displayName, bio: updated.bio, avatarKey: updated.avatarKey });
      setSaved(true);
    } catch (e) {
      showAlert('Could not save', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'px-4 rounded-2xl bg-[#142238] border border-[#263B55] text-[#F1F5FB] text-base';

  return (
    <SafeAreaView className="flex-1 bg-[#0B1422]">
      <ScreenHeader title="Edit profile" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <View className="items-center">
            <Avatar user={{ ...user, displayName: displayName || null }} avatarKey={avatarKey} photo={photo?.uri} size={96} />
            <TouchableOpacity onPress={pickPhoto} activeOpacity={0.85} className="flex-row items-center mt-4 px-4 h-10 rounded-full bg-[#192C46] border border-[#3A5A80]" style={{ gap: 6 }}>
              <Ionicons name="image-outline" size={18} color="#8CB5EC" />
              <Text className="text-[#DCE6F4] font-semibold">Choose from gallery</Text>
            </TouchableOpacity>
          </View>

          <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mt-6 mb-2">PICTURES</Text>
          <View className="flex-row flex-wrap">
            {PICTURE_KEYS.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => pickKey(key)}
                activeOpacity={0.8}
                style={{ backgroundColor: PICTURE_AVATARS[key].bg, borderWidth: !photo && avatarKey === key ? 3 : 0, borderColor: '#F1F5FB' }}
                className="w-12 h-12 rounded-full m-1.5 items-center justify-center"
              >
                <MaterialCommunityIcons name={PICTURE_AVATARS[key].icon} size={26} color="#0B1422" />
              </TouchableOpacity>
            ))}
          </View>

          <Text className="text-[#91A5C0] text-xs font-bold tracking-widest mt-4 mb-2">COLOURS WITH YOUR INITIALS</Text>
          <View className="flex-row flex-wrap">
            {AVATAR_KEYS.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => pickKey(key)}
                activeOpacity={0.8}
                style={{ backgroundColor: avatarColor(key), borderWidth: !photo && avatarKey === key ? 3 : 0, borderColor: '#F1F5FB' }}
                className="w-12 h-12 rounded-full m-1.5"
              />
            ))}
          </View>

          <Text className="text-[#DCE6F4] text-sm font-semibold mt-8 mb-2">Username</Text>
          <View className="h-14 px-4 rounded-2xl bg-[#0F1B2D] border border-[#263B55] flex-row items-center">
            <Text className="text-[#91A5C0] text-base flex-1">@{user.username}</Text>
            <Ionicons name="lock-closed" size={16} color="#7186A1" />
          </View>
          <Text className="text-[#7186A1] text-xs mt-1">Your username is how friends find you. It cannot be changed.</Text>

          <Text className="text-[#DCE6F4] text-sm font-semibold mt-5 mb-2">Display name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={40}
            placeholder={user.username}
            placeholderTextColor="#7186A1"
            className={`h-14 ${inputClass}`}
          />
          <Text className="text-[#7186A1] text-xs mt-1">The name friends see on your profile, chats and leaderboards. You can change it any time.</Text>

          <Text className="text-[#DCE6F4] text-sm font-semibold mt-5 mb-2">Bio</Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            maxLength={160}
            multiline
            placeholder="A line about your training"
            placeholderTextColor="#7186A1"
            textAlignVertical="top"
            className={`min-h-[96px] py-3 ${inputClass}`}
          />
          <Text className="text-[#7186A1] text-xs mt-1 text-right">{bio.length}/160</Text>

          <View className="flex-row items-center mt-6 p-4 rounded-2xl bg-[#142238] border border-[#263B55]">
            <View className="flex-1 pr-3">
              <Text className="text-[#F1F5FB] font-semibold">Show me on friends leaderboards</Text>
              <Text className="text-[#91A5C0] text-xs mt-1">When off, your friends will not see your numbers in the rankings.</Text>
            </View>
            <Switch value={onBoards} onValueChange={setOnBoards} trackColor={{ true: '#719AD1', false: '#263B55' }} thumbColor="#F1F5FB" />
          </View>

          <TouchableOpacity
            onPress={save}
            disabled={saving}
            activeOpacity={0.8}
            className={`h-14 rounded-2xl bg-[#719AD1] items-center justify-center mt-6 ${saving ? 'opacity-50' : ''}`}
          >
            <Text className="text-[#0B1422] font-bold text-base">{saving ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}