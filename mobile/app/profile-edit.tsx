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
import { C } from '@/lib/theme';
import { LinearGradient } from 'expo-linear-gradient';
import { BANNERS, BANNER_KEYS, bannerColors } from '@/lib/banner';
export default function ProfileEdit() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const patchUser = useAuth((state) => state.patchUser);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatarKey, setAvatarKey] = useState(user?.avatarKey ?? 'a1');
  // Colour of the banner at the top of the profile, seen by everyone who opens it
  const [bannerKey, setBannerKey] = useState(user?.bannerKey ?? 'b1');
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
      bannerKey !== (user.bannerKey ?? 'b1') ||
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
        bannerKey,
      });
      await LeaderboardService.setPrivacy(onBoards);
      patchUser({ displayName: updated.displayName, bio: updated.bio, avatarKey: updated.avatarKey, bannerKey: updated.bannerKey });
      setSaved(true);
    } catch (e) {
      showAlert('Could not save', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'px-4 rounded-2xl bg-th-card border border-th-line text-th-text text-base';

  return (
    <SafeAreaView className="flex-1 bg-th-bg">
      <ScreenHeader title="Edit profile" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {/* Preview: the banner and picture as they appear on the profile */}
          <LinearGradient colors={bannerColors(bannerKey)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 96, borderRadius: 24 }} />
          <View className="items-center" style={{ marginTop: -52 }}>
            <View className="rounded-full p-1 bg-th-bg">
              <Avatar user={{ ...user, displayName: displayName || null }} avatarKey={avatarKey} photo={photo?.uri} size={96} />
            </View>
            <TouchableOpacity onPress={pickPhoto} activeOpacity={0.85} className="flex-row items-center mt-4 px-4 h-10 rounded-full bg-th-card2 border border-th-line3" style={{ gap: 6 }}>
              <Ionicons name="image-outline" size={18} color={C.accent} />
              <Text className="text-th-text2 font-semibold">Choose from gallery</Text>
            </TouchableOpacity>
          </View>

          <Text className="text-th-muted text-xs font-bold tracking-widest mt-6 mb-2">PICTURES</Text>
          <View className="flex-row flex-wrap">
            {PICTURE_KEYS.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => pickKey(key)}
                activeOpacity={0.8}
                style={{ backgroundColor: PICTURE_AVATARS[key].bg, borderWidth: !photo && avatarKey === key ? 3 : 0, borderColor: C.text }}
                className="w-12 h-12 rounded-full m-1.5 items-center justify-center"
              >
                <MaterialCommunityIcons name={PICTURE_AVATARS[key].icon} size={26} color="#0B1422" />
              </TouchableOpacity>
            ))}
          </View>

          <Text className="text-th-muted text-xs font-bold tracking-widest mt-4 mb-2">COLOURS WITH YOUR INITIALS</Text>
          <View className="flex-row flex-wrap">
            {AVATAR_KEYS.map((key) => (
              <TouchableOpacity
                key={key}
                onPress={() => pickKey(key)}
                activeOpacity={0.8}
                style={{ backgroundColor: avatarColor(key), borderWidth: !photo && avatarKey === key ? 3 : 0, borderColor: C.text }}
                className="w-12 h-12 rounded-full m-1.5"
              />
            ))}
          </View>

          <Text className="text-th-muted text-xs font-bold tracking-widest mt-6 mb-2">PROFILE BANNER</Text>
          <View className="flex-row flex-wrap" style={{ marginHorizontal: -4 }}>
            {BANNER_KEYS.map((key) => {
              const on = bannerKey === key;
              return (
                <TouchableOpacity key={key} onPress={() => setBannerKey(key)} activeOpacity={0.85} style={{ width: '25%', padding: 4 }}>
                  <LinearGradient
                    colors={bannerColors(key)}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{ height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 0, borderColor: C.text }}
                  >
                    {on ? <Ionicons name="checkmark" size={20} color="#FFFFFF" /> : null}
                  </LinearGradient>
                  <Text className={`text-xs text-center mt-1 ${on ? 'text-th-text font-bold' : 'text-th-muted'}`}>{BANNERS[key].label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text className="text-th-dim text-xs mt-1">Shown at the top of your profile, for everyone who opens it.</Text>

          <Text className="text-th-text2 text-sm font-semibold mt-8 mb-2">Username</Text>
          <View className="h-14 px-4 rounded-2xl bg-th-well border border-th-line flex-row items-center">
            <Text className="text-th-muted text-base flex-1">@{user.username}</Text>
            <Ionicons name="lock-closed" size={16} color={C.dim} />
          </View>
          <Text className="text-th-dim text-xs mt-1">Your username is how friends find you. It cannot be changed.</Text>

          <Text className="text-th-text2 text-sm font-semibold mt-5 mb-2">Display name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            maxLength={40}
            placeholder={user.username}
            placeholderTextColor={C.dim}
            className={`h-14 ${inputClass}`}
          />
          <Text className="text-th-dim text-xs mt-1">The name friends see on your profile, chats and leaderboards. You can change it any time.</Text>

          <Text className="text-th-text2 text-sm font-semibold mt-5 mb-2">Bio</Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            maxLength={160}
            multiline
            placeholder="A line about your training"
            placeholderTextColor={C.dim}
            textAlignVertical="top"
            className={`min-h-[96px] py-3 ${inputClass}`}
          />
          <Text className="text-th-dim text-xs mt-1 text-right">{bio.length}/160</Text>

          <View className="flex-row items-center mt-6 p-4 rounded-2xl bg-th-card border border-th-line">
            <View className="flex-1 pr-3">
              <Text className="text-th-text font-semibold">Show me on friends leaderboards</Text>
              <Text className="text-th-muted text-xs mt-1">When off, your friends will not see your numbers in the rankings.</Text>
            </View>
            <Switch value={onBoards} onValueChange={setOnBoards} trackColor={{ true: C.primary, false: C.line }} thumbColor={C.text} />
          </View>

          <TouchableOpacity
            onPress={save}
            disabled={saving}
            activeOpacity={0.8}
            className={`h-14 rounded-2xl bg-th-primary items-center justify-center mt-6 ${saving ? 'opacity-50' : ''}`}
          >
            <Text className="text-th-ink font-bold text-base">{saving ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}