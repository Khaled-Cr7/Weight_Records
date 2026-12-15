import React, { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, TouchableOpacity, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { GhostIcon } from '@/components/ui/Design';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SocialService } from '@/services/socialService';
import { MessageService } from '@/services/messageService';
import { ChallengeService } from '@/services/challengeService';
import type { FriendsOverview } from '@/services/types/social';
import type { ConversationItem } from '@/services/types/message';
import { SmallButton, UserRow } from '@/components/UserRow';
import { Avatar } from '@/components/Avatar';
import { ActionSheet } from '@/components/chat/ActionSheet';
import { listTime } from '@/lib/chatFormat';
import { ApiError } from '@/lib/api';

import { showAlert } from '@/components/ui/Dialog';
import { useAuth } from '@/store/auth';
import { friendsSeenAt, newlyAccepted } from '@/lib/friendUpdates';
import { C } from '@/lib/theme';
function Tile({
  title,
  hint,
  icon,
  colors,
  badge,
  onPress,
}: {
  title: string;
  hint: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  colors: [string, string];
  badge?: number;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.88} className="flex-1">
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 16, height: 132, overflow: 'hidden', justifyContent: 'flex-end' }}>
        <GhostIcon icon={icon} />
        {badge ? (
          <View className="absolute top-3 left-3 bg-white min-w-[24px] h-6 px-2 rounded-full items-center justify-center">
            <Text style={{ color: colors[0] }} className="text-xs font-extrabold">
              {badge}
            </Text>
          </View>
        ) : null}
        <Text className="text-white text-lg font-extrabold">{title}</Text>
        <Text className="text-white/85 text-xs mt-0.5" numberOfLines={2}>
          {hint}
        </Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

export default function Social() {
  const router = useRouter();
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [chats, setChats] = useState<ConversationItem[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [chatMenu, setChatMenu] = useState<ConversationItem | null>(null);
  const [challengeBadge, setChallengeBadge] = useState(0);
  const [activeChallenges, setActiveChallenges] = useState(0);
  const [friendUpdates, setFriendUpdates] = useState(0);
  const myId = useAuth((s) => s.user?.id);

  const loadChats = useCallback(async () => {
    try {
      setChats((await MessageService.conversations()).items);
    } catch {
      /* keep what we have */
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const overview = await SocialService.overview();
      setData(overview);
      // Requests the user sent that were accepted since they last opened the friends list
      if (myId) setFriendUpdates(newlyAccepted(overview, await friendsSeenAt(myId)).length);
      void loadChats();
      Promise.all([ChallengeService.list(), ChallengeService.pending()])
        .then(([list, pending]) => {
          setChallengeBadge(list.invites.length + pending.length);
          setActiveChallenges(list.active.length);
        })
        .catch(() => {});
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your friends');
    }
  }, [loadChats, myId]);

  // Refresh when the tab opens, and keep the chat list fresh while it is showing
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void loadChats(), 8000);
      return () => clearInterval(timer);
    }, [load, loadChats])
  );

  const answer = async (userId: string, accept: boolean) => {
    setBusyId(userId);
    try {
      if (accept) await SocialService.accept(userId);
      else await SocialService.removeRequest(userId);
      await load();
    } catch (e) {
      showAlert('Error', e instanceof ApiError ? e.message : 'Something went wrong');
    } finally {
      setBusyId(null);
    }
  };

  const deleteChat = (c: ConversationItem) =>
    showAlert('Delete this chat?', 'The messages are deleted for you only. A new message from your friend starts a fresh chat.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete chat',
        style: 'destructive',
        onPress: async () => {
          try {
            await MessageService.deleteChat(c.user.id);
            setChats((current) => (current ? current.filter((x) => x.user.id !== c.user.id) : current));
          } catch (e) {
            showAlert('Error', e instanceof ApiError ? e.message : 'Could not delete the chat');
          }
        },
      },
    ]);

  const openChat = (userId: string) => router.push({ pathname: '/messages/[userId]', params: { userId } } as any);

  return (
    <SafeAreaView className="flex-1 bg-th-bg" edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.accent}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View className="flex-row items-center">
          <View className="flex-1">
            <Text className="text-th-text text-3xl font-bold">Social</Text>
            <Text className="text-th-muted mt-1">Train together. Grow stronger.</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/friend-list' as any)} activeOpacity={0.8} className="w-11 h-11 rounded-full bg-th-card border border-th-line items-center justify-center mr-2">
            <Ionicons name="people" size={20} color={C.accent} />
            {friendUpdates > 0 ? (
              <View className="absolute -top-1 -right-1 bg-[#E25C5C] min-w-[20px] h-5 px-1 rounded-full items-center justify-center border-2 border-th-bg">
                <Text className="text-white text-[10px] font-extrabold">{friendUpdates}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push('/friend-search')} activeOpacity={0.8} className="w-11 h-11 rounded-full bg-th-primary items-center justify-center">
            <Ionicons name="person-add" size={20} color={C.ink} />
          </TouchableOpacity>
        </View>

        <View className="flex-row mt-6" style={{ gap: 12 }}>
          <Tile title="Leaderboard" hint="Rank among your friends" icon="podium" colors={['#8A6A10', '#D08A22']} onPress={() => router.push('/leaderboard' as any)} />
          <Tile
            title="Challenges"
            hint={activeChallenges > 0 ? `${activeChallenges} active` : 'Race your friends'}
            icon="trophy"
            colors={['#2B4C9B', '#7A3FA8']}
            badge={challengeBadge}
            onPress={() => router.push('/challenges' as any)}
          />
        </View>

        {!data && !error ? <ActivityIndicator color={C.accent} style={{ marginTop: 30 }} /> : null}
        {error ? <Text className="text-th-red mt-6">{error}</Text> : null}

        {data && data.incoming.length > 0 ? (
          <View className="mt-8">
            <Text className="text-th-muted text-xs font-semibold mb-3">REQUESTS ({data.incoming.length})</Text>
            {data.incoming.map((row) => (
              <UserRow
                key={row.user.id}
                user={row.user}
                right={
                  <View className="flex-row">
                    <SmallButton label="Decline" tone="ghost" disabled={busyId === row.user.id} onPress={() => answer(row.user.id, false)} />
                    <SmallButton label="Accept" disabled={busyId === row.user.id} onPress={() => answer(row.user.id, true)} />
                  </View>
                }
              />
            ))}
          </View>
        ) : null}

        {data ? (
          <View className="mt-8">
            <View className="flex-row items-center mb-3">
              <Text className="text-th-muted text-xs font-semibold flex-1">MESSAGES</Text>
              {data.friends.length > 0 ? (
                <TouchableOpacity onPress={() => router.push('/messages' as any)} hitSlop={10} className="flex-row items-center">
                  <Ionicons name="create-outline" size={18} color={C.accent} />
                  <Text className="text-th-accent text-xs font-bold ml-1">New</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {data.friends.length === 0 && !(chats && chats.length > 0) ? (
              <View className="bg-th-card border border-th-line rounded-3xl p-6">
                <Text className="text-th-text font-bold text-lg">No friends yet</Text>
                <Text className="text-th-muted mt-2">Search a username to add your first training partner. Your chats will show up here.</Text>
                <TouchableOpacity onPress={() => router.push('/friend-search')} className="mt-4 self-start bg-th-primary px-5 py-3 rounded-full">
                  <Text className="text-th-ink font-bold">Find friends</Text>
                </TouchableOpacity>
              </View>
            ) : chats && chats.length === 0 ? (
              <View className="items-center py-8">
                <Ionicons name="chatbubbles-outline" size={40} color={C.line2} />
                <Text className="text-th-muted mt-3 text-center">No chats yet. Say hi to a friend.</Text>
                <TouchableOpacity onPress={() => router.push('/messages' as any)} className="mt-4 bg-th-primary px-5 py-3 rounded-full">
                  <Text className="text-th-ink font-bold">New message</Text>
                </TouchableOpacity>
              </View>
            ) : (
              chats?.map((c) => (
                <TouchableOpacity key={c.user.id} onPress={() => openChat(c.user.id)} onLongPress={() => setChatMenu(c)} delayLongPress={350} activeOpacity={0.8} className="flex-row items-center py-3">
                  <Avatar user={c.user} size={54} />
                  <View className="flex-1 ml-3">
                    <View className="flex-row items-center">
                      <Text className={`text-base flex-1 ${c.unread > 0 ? 'text-th-text font-extrabold' : 'text-th-text font-bold'}`} numberOfLines={1}>
                        {c.user.displayName || c.user.username}
                      </Text>
                      {c.lastMessage ? <Text className={`text-xs ml-2 ${c.unread > 0 ? 'text-th-accent font-bold' : 'text-th-dim'}`}>{listTime(c.lastMessage.createdAt)}</Text> : null}
                    </View>
                    <View className="flex-row items-center mt-1">
                      <Text className={`text-sm flex-1 ${c.unread > 0 ? 'text-th-text2 font-semibold' : 'text-th-muted'}`} numberOfLines={1}>
                        {c.lastMessage?.preview ?? ''}
                      </Text>
                      {c.unread > 0 ? (
                        <View className="bg-th-primary min-w-[22px] h-[22px] px-1.5 rounded-full items-center justify-center ml-2">
                          <Text className="text-th-ink text-xs font-extrabold">{c.unread}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>
        ) : null}
      </ScrollView>
      <ActionSheet
        visible={chatMenu !== null}
        title={chatMenu ? chatMenu.user.displayName || chatMenu.user.username : undefined}
        actions={chatMenu ? [{ label: 'Delete chat', icon: 'trash-outline', danger: true, onPress: () => deleteChat(chatMenu) }] : []}
        onClose={() => setChatMenu(null)}
      />
    </SafeAreaView>
  );
}